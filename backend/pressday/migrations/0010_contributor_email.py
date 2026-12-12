from django.db import migrations, models


def forget_every_press_day(apps, schema_editor):
    """Deletes every press day, with everything under it, and every browser session.

    Safe only because staging and production hold mock data (decided 10 Dec 2026). Once a
    database holds a real press day, this migration would destroy it: carry the rows across
    instead.

    Existing contributors have no email to be unique on, or to rejoin by, so none is kept.
    Browser sessions go too: adding the constraint rebuilds the contributor table and its ids
    start again, so no browser may hold an id from before.
    """
    apps.get_model("pressday", "PressDay").objects.all().delete()
    apps.get_model("sessions", "Session").objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [
        ("pressday", "0009_record_at_print"),
        ("sessions", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(forget_every_press_day, migrations.RunPython.noop),
        migrations.AddField(
            model_name="contributor",
            name="email",
            field=models.EmailField(default="", max_length=254),
            preserve_default=False,
        ),
        migrations.AddConstraint(
            model_name="contributor",
            constraint=models.UniqueConstraint(
                fields=("press_day", "email"), name="one_place_per_email"
            ),
        ),
    ]
