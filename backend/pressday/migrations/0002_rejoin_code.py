import secrets

from django.db import migrations, models

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def give_each_contributor_a_code(apps, _schema_editor):
    # Row by row: a default on the field would give every existing contributor the same code.
    Contributor = apps.get_model("pressday", "Contributor")
    for contributor in Contributor.objects.all():
        contributor.rejoin_code = "".join(secrets.choice(ALPHABET) for _ in range(6))
        contributor.code_from_migration = True
        contributor.save(update_fields=["rejoin_code", "code_from_migration"])


class Migration(migrations.Migration):
    dependencies = [
        ("pressday", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="contributor",
            name="rejoin_code",
            field=models.CharField(default="", max_length=6),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="contributor",
            name="wrong_rejoin_codes",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="contributor",
            name="code_from_migration",
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(give_each_contributor_a_code, migrations.RunPython.noop),
    ]
