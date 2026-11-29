from alembic import context

from models import Base, engine


def run_migrations() -> None:
    """Run schema migrations against the runtime database."""
    if context.is_offline_mode():
        context.configure(
            url=engine.url.render_as_string(hide_password=False),
            target_metadata=Base.metadata,
            literal_binds=True,
        )
        with context.begin_transaction():
            context.run_migrations()
        return
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()


run_migrations()
