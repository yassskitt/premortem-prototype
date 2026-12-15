from django.db import migrations, models


class Migration(migrations.Migration):
    """Counts the round's passes in a row in place of whether the current pass had a share.

    Dropping `pass_shared` is safe: it matters only inside a live round, and a round in progress
    at deploy starts its count at 0, which can only make it longer.
    """

    dependencies = [("pressday", "0014_note_position")]

    operations = [
        migrations.RemoveField(model_name="session", name="pass_shared"),
        migrations.AddField(
            model_name="session",
            name="passes_in_a_row",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="session",
            name="round_ends_at",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
    ]
