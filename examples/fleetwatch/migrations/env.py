import os

from alembic import context
from sqlalchemy import create_engine, text

from fleetwatch.models import Base

config = context.config
target_metadata = Base.metadata
url = os.environ.get("DATABASE_URL", config.get_main_option("sqlalchemy.url"))
if url is None:
    raise RuntimeError("DATABASE_URL is required")

if context.is_offline_mode():
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    with create_engine(url).begin() as connection:
        extension_tables = set(
            connection.execute(
                text(
                    "SELECT c.relname FROM pg_class c JOIN pg_depend d ON d.objid = c.oid AND d.classid = 'pg_class'::regclass WHERE d.deptype = 'e' AND c.relkind IN ('r', 'p', 'v')"
                )
            ).scalars()
        )
        extension_tables.update(
            connection.execute(
                text(
                    "SELECT tablename FROM pg_tables WHERE schemaname IN ('tiger', 'tiger_data', 'topology')"
                )
            ).scalars()
        )

        def include_name(name: str | None, type_: str, parent_names: object) -> bool:
            return type_ != "table" or name not in extension_tables

        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_name=include_name,
        )
        with context.begin_transaction():
            context.run_migrations()
