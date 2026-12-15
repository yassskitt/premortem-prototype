from django.db import migrations, models

# The owner's old calls, as the calls that replaced them.
NEW_CALLS = {"go": "proceed", "hold": "modify", "rethink": "reconsider"}


def to_the_new_calls_and_totals(apps, schema_editor):
    """Each stored call becomes the call that replaced it, and every printed record gains the
    keys the totals and metrics now have, so every record has the same shape.

    "Hold until the corrections are in" isn't quite "Change the plan before committing", so a
    held call now reads as a modified one. Safe because every press day so far holds demo data;
    unsafe once a real owner's call is stored, as the record would then say what they didn't.

    A record printed before the new keys didn't keep who was covered, who was asked or who
    raised what, so those are null. The shift is after minus before on the percent scale, and
    null on the old 1-5 scale, whose averages don't subtract into points.
    """
    PressDay = apps.get_model("pressday", "PressDay")
    for old, new in NEW_CALLS.items():
        PressDay.objects.filter(owners_call=old).update(owners_call=new)
    for press_day in PressDay.objects.filter(printed_at__isnull=False):
        totals = press_day.totals
        if totals is not None:
            confidence = totals.get("confidence")
            if confidence is not None:
                on_percent = confidence["scale"] == 100
                shift = int(confidence["after"]) - int(confidence["before"]) if on_percent else None
                confidence |= {"of": None, "shift": shift}
            if totals.get("said_everything") is not None:
                totals["said_everything"]["asked"] = None
        if press_day.metrics is not None:
            press_day.metrics["new_voices"] = None
        press_day.save(update_fields=["totals", "metrics"])


class Migration(migrations.Migration):
    dependencies = [("pressday", "0018_watch_list_and_last_pass")]

    operations = [
        migrations.AlterField(
            model_name="pressday",
            name="owners_call",
            field=models.CharField(blank=True, max_length=10),
        ),
        migrations.AddField(
            model_name="pressday",
            name="ended_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.RunPython(to_the_new_calls_and_totals, migrations.RunPython.noop),
    ]
