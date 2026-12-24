# Run: cd infrastructure && tofu init -backend=false && tofu test
# Plans against mock providers: no Azure credentials, nothing is created.
# The data containers the Functions code reads by name and partitions by the token's user id.

mock_provider "azurerm" {
  mock_resource "azurerm_resource_group" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg" }
  }
  mock_resource "azurerm_service_plan" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.Web/serverFarms/bikebuddy-plan" }
  }
  mock_resource "azurerm_storage_account" {
    defaults = {
      id                    = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.Storage/storageAccounts/bikebuddyfilesabc123"
      primary_blob_endpoint = "https://bikebuddyfilesabc123.blob.core.windows.net/"
    }
  }
  mock_resource "azurerm_logic_app_workflow" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.Logic/workflows/bikebuddy-budget-stop" }
  }
  mock_resource "azurerm_monitor_action_group" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.Insights/actionGroups/bikebuddy-budget-stop" }
  }
  mock_resource "azurerm_logic_app_trigger_http_request" {
    defaults = { callback_url = "https://prod-00.northeurope.logic.azure.com/workflows/mock/triggers/budget-exceeded/paths/invoke" }
  }
  mock_resource "azurerm_log_analytics_workspace" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.OperationalInsights/workspaces/bikebuddy-logs" }
  }
  mock_resource "azurerm_application_insights" {
    defaults = {
      id                = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.Insights/components/bikebuddy-insights"
      connection_string = "InstrumentationKey=00000000-0000-0000-0000-000000000000"
    }
  }
  mock_resource "azurerm_application_insights_standard_web_test" {
    defaults = { id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/bikebuddy-rg/providers/Microsoft.Insights/webTests/bikebuddy-health" }
  }
}

mock_provider "random" {
  mock_resource "random_string" {
    defaults = { result = "abc123" }
  }
}

variables {
  entra_tenant_subdomain = "bikebuddy"
  entra_tenant_id        = "00000000-0000-0000-0000-000000000000"
  entra_client_id        = "11111111-1111-1111-1111-111111111111"
  budget_contact_email   = "ops@example.com"
}

run "tracks_are_partitioned_like_tours" {
  command = plan
  assert {
    condition     = azurerm_cosmosdb_sql_container.tracks.name == "tracks"
    error_message = "functions/src/lib/db.js opens the tracks container by the name \"tracks\"."
  }
  assert {
    condition = (
      azurerm_cosmosdb_sql_container.tracks.partition_key_paths ==
      azurerm_cosmosdb_sql_container.tours.partition_key_paths
    )
    error_message = "A track sits in its tour's partition key (/userId), read by the tour's id (#615)."
  }
  assert {
    condition = contains(
      [for path in azurerm_cosmosdb_sql_container.tracks.indexing_policy[0].excluded_path : path.path],
      "/heatmapData/*",
    )
    error_message = "Track points are read by id only; indexing them would only raise the write RU."
  }
}

run "plans_are_partitioned_like_tours" {
  command = plan
  assert {
    condition     = azurerm_cosmosdb_sql_container.plans.name == "plans"
    error_message = "functions/src/lib/db.js opens the plans container by the name \"plans\"."
  }
  assert {
    condition = (
      azurerm_cosmosdb_sql_container.plans.partition_key_paths ==
      azurerm_cosmosdb_sql_container.tours.partition_key_paths
    )
    error_message = "A plan sits in its rider's partition (/userId), like a tour."
  }
  assert {
    condition = toset([
      for path in azurerm_cosmosdb_sql_container.plans.indexing_policy[0].excluded_path : path.path
    ]) == toset(["/points/*", "/stops/*"])
    error_message = "A plan's points and stops are never queried; indexing them would only raise the write RU."
  }
}
