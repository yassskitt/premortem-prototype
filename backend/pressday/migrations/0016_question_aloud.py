from django.db import migrations, models


class Migration(migrations.Migration):
    """Lets an author answer a clarifying question out loud instead of in text."""

    dependencies = [("pressday", "0015_session_passes_in_a_row")]

    operations = [
        migrations.AddField(
            model_name="question",
            name="aloud",
            field=models.BooleanField(default=False),
        ),
    ]
