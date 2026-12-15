from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("pressday", "0017_quick_revote"),
    ]

    operations = [
        migrations.AddField(
            model_name="editionitem",
            name="watch",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="session",
            name="last_pass",
            field=models.BooleanField(default=False),
        ),
    ]
