import os
import sys

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from pressday.demo import API_URL, Demo, ensure_facilitator, wait_for_api
from pressday.models import PHASES


class Command(BaseCommand):
    help = "Run a press day with a scripted cast of six, against the running development app."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--to",
            choices=list(PHASES),
            help="also play the facilitator up to the start of this phase, then hand over",
        )
        parser.add_argument(
            "--pace",
            type=float,
            default=1.0,
            help="how long the cast takes over each action; 0 for no waits",
        )
        parser.add_argument("--url", default=API_URL, help="the API's address")

    def handle(self, *args, to: str | None, pace: float, url: str, **options) -> None:
        if not settings.DEBUG:
            raise CommandError("demo runs only in development, with DJANGO_DEBUG=1")
        if pace < 0:
            raise CommandError("--pace must be 0 or more")
        password = ensure_facilitator(os.environ.get("DEMO_PASSWORD"))
        try:
            wait_for_api(url)
            demo = Demo(api=url, password=password, to=to, pace=pace, out=sys.stdout)
            demo.start()
            demo.run(poll=1.0 if pace else 0.2)
        except RuntimeError as error:
            raise CommandError(str(error)) from error
        except KeyboardInterrupt:
            self.stdout.write("demo: stopped")
