from django.db import migrations, models


def number_each_seats_notes(apps, schema_editor):
    Note = apps.get_model("pressday", "Note")
    numbered = []
    seat, place = None, 0
    for note in Note.objects.order_by("seat_id", "created_at", "id"):
        if note.seat_id != seat:
            seat, place = note.seat_id, 0
        place += 1
        note.position = place
        numbered.append(note)
    Note.objects.bulk_update(numbered, ["position"])


class Migration(migrations.Migration):
    dependencies = [("pressday", "0013_press_day_success")]

    operations = [
        migrations.AddField(
            model_name="note",
            name="position",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.RunPython(number_each_seats_notes, migrations.RunPython.noop),
    ]
