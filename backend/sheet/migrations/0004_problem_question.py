from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('sheet', '0003_mcq_source_owner'),
    ]

    operations = [
        migrations.AddField(
            model_name='problem',
            name='question',
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
