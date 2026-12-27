resource "azurerm_cosmosdb_account" "main" {
  name                = "bikebuddy-cosmos-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  offer_type          = "Standard"
  kind                = "GlobalDocumentDB"

  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.main.location
    failover_priority = 0
    zone_redundant    = false
  }

  capabilities {
    name = "EnableServerless"
  }

  # Point-in-time restore for 7 days, free at this tier. Periodic -> Continuous is one-way, in place.
  backup {
    type = "Continuous"
    tier = "Continuous7Days"
  }

  tags = local.tags

  lifecycle {
    prevent_destroy = true
  }
}

resource "azurerm_cosmosdb_sql_database" "main" {
  name                = "bikebuddy"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name

  lifecycle {
    prevent_destroy = true
  }
}

resource "azurerm_cosmosdb_sql_container" "users" {
  name                = "users"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/id"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Entra object ids queued by DeleteAccount and drained by process-deletions.yml.
resource "azurerm_cosmosdb_sql_container" "deletions" {
  name                = "deletions"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/id"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "azurerm_cosmosdb_sql_container" "tours" {
  name                = "tours"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/userId"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
    # Never queried; indexing them would only raise the write RU.
    excluded_path { path = "/heatmapData/*" }
    excluded_path { path = "/images/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# One track per tour, keyed by the tour id in the rider's partition: tour queries never load points (#615).
resource "azurerm_cosmosdb_sql_container" "tracks" {
  name                = "tracks"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/userId"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
    # Read by id only; indexing the points would only raise the write RU.
    excluded_path { path = "/heatmapData/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Planned routes, apart from the tours: no reader of rides can count a plan as one.
resource "azurerm_cosmosdb_sql_container" "plans" {
  name                = "plans"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/userId"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
    # Never queried; indexing them would only raise the write RU.
    excluded_path { path = "/points/*" }
    excluded_path { path = "/stops/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Groups of tours, and multi-day trips.
resource "azurerm_cosmosdb_sql_container" "collections" {
  name                = "collections"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/userId"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
    # Never queried; indexing them would only raise the write RU.
    excluded_path { path = "/days/*" }
    excluded_path { path = "/stays/*" }
    excluded_path { path = "/ideas/*" }
    excluded_path { path = "/tourIds/*" }
    excluded_path { path = "/planIds/*" }
    excluded_path { path = "/itemOrder/*" }
    excluded_path { path = "/rule/*" }
    excluded_path { path = "/list/*" }
    excluded_path { path = "/costs/*" }
    excluded_path { path = "/papers/*" }
    excluded_path { path = "/highlights/*" }
    excluded_path { path = "/texts/*" }
    excluded_path { path = "/dismissedImages/*" }
    excluded_path { path = "/recentSaveIds/*" }
    excluded_path { path = "/retiredRouteIds/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# One calculated route per day of a trip: a changed name or note never rewrites its points.
resource "azurerm_cosmosdb_sql_container" "collection_routes" {
  name                = "collectionRoutes"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  database_name       = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths = ["/userId"]

  indexing_policy {
    indexing_mode = "consistent"
    included_path { path = "/*" }
    # Never queried; indexing them would only raise the write RU.
    excluded_path { path = "/points/*" }
    excluded_path { path = "/outline/*" }
    excluded_path { path = "/profile/*" }
    excluded_path { path = "/checkpoints/*" }
  }

  lifecycle {
    prevent_destroy = true
  }
}
