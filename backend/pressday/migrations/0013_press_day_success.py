from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("pressday", "0012_correction_accepted")]

    operations = [
        migrations.AddField(
            model_name="pressday",
            name="success",
            field=models.CharField(blank=True, default="", max_length=500),
        ),
    ]
