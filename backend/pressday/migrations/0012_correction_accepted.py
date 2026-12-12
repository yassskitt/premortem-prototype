from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("pressday", "0011_confidence_percent")]

    operations = [
        migrations.AddField(
            model_name="boarditem",
            name="accepted",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="editionitem",
            name="accepted",
            field=models.BooleanField(default=False),
        ),
    ]
