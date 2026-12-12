from django.db import migrations, models
from django.db.models import F


def move_to_the_new_scales(apps, schema_editor):
    """Live confidence answers go from 1-5 to percent, 1 as 0% and 5 as 100%.

    Printed totals keep their numbers, which were answered on the old scales, and gain the
    keys the new totals have, so every record has the same shape: a confidence total says it
    is out of 5, and a "Said everything?" total has no 1-5 average.
    """
    Seat = apps.get_model("pressday", "Seat")
    for field in ("confidence", "closing_confidence"):
        Seat.objects.filter(**{f"{field}__isnull": False}).update(**{field: (F(field) - 1) * 25})
    PressDay = apps.get_model("pressday", "PressDay")
    for press_day in PressDay.objects.filter(totals__isnull=False):
        totals = press_day.totals
        if totals.get("confidence") is not None:
            totals["confidence"]["scale"] = 5
        if totals.get("said_everything") is not None:
            totals["said_everything"]["average"] = None
        press_day.save(update_fields=["totals"])


class Migration(migrations.Migration):
    dependencies = [("pressday", "0010_contributor_email")]

    operations = [
        migrations.RunPython(move_to_the_new_scales, migrations.RunPython.noop),
        # Deletes every live "Said everything?" answer: a yes or no has no 1-5 value, so those
        # people are asked again. Safe because the question is open until print, which deletes
        # the seats anyway, and printed records keep their totals. Unsafe if a seat could
        # outlive print or the question close before it: the answer would be lost, not re-asked.
        migrations.RemoveField(model_name="seat", name="said_everything"),
        migrations.AddField(
            model_name="seat",
            name="said_everything",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
    ]
