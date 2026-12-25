"""Hard spending cap: when the project's budget reports actual cost >= budget, unlink billing.

Triggered by the budget's Pub/Sub notifications (sent several times a day). Unlinking billing
stops every billable service in the project; re-link billing in the console to bring it back.
DRY_RUN=1 only checks that this function is allowed to do it, and logs what it would do.
"""
import base64
import json
import os

import functions_framework
from google.cloud import billing_v1, resourcemanager_v3

PROJECT = os.environ["TARGET_PROJECT"]
DRY_RUN = os.environ.get("DRY_RUN", "0") == "1"
NEEDED = ["resourcemanager.projects.deleteBillingAssignment"]


@functions_framework.cloud_event
def cap(event):
    msg = json.loads(base64.b64decode(event.data["message"]["data"]).decode())
    cost, budget = float(msg.get("costAmount", 0)), float(msg.get("budgetAmount", 0))
    print(json.dumps({"budget": msg.get("budgetDisplayName"), "cost": cost, "budget_amount": budget,
                      "dry_run": DRY_RUN}))
    if budget <= 0 or cost < budget:
        return
    name = f"projects/{PROJECT}"
    if DRY_RUN:
        granted = resourcemanager_v3.ProjectsClient().test_iam_permissions(
            resource=name, permissions=NEEDED).permissions
        print(json.dumps({"would_disable_billing": PROJECT, "has_permission": set(NEEDED) <= set(granted)}))
        return
    client = billing_v1.CloudBillingClient()
    if not client.get_project_billing_info(name=name).billing_enabled:
        print("billing already disabled")
        return
    client.update_project_billing_info(name=name, project_billing_info=billing_v1.ProjectBillingInfo(billing_account_name=""))
    print(json.dumps({"billing_disabled": PROJECT, "cost": cost, "budget_amount": budget}))
