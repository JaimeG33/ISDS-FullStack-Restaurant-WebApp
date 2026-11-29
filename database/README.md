# Database

Store MySQL schema files in `schema/`, incremental changes in `migrations/`,
and synthetic development data in `seeds/`.

The existing RDS MySQL database is connected through the backend catalog reader.
Sanitized live catalog metadata and DDL snapshots are stored in `reference/`.
These snapshots are evidence, not executable migrations, and cover only the nine
tables visible to the catalog reader. Preserve their exact SQL identifiers.
Do not commit database credentials or production/customer data.
