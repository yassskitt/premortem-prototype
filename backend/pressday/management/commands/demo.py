import os
import sys

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from pressday.demo import API_URL, Demo, ensure_facilitator, wait_for_api
from pressday.demo_story import Story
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
        parser.add_argument(
            "--story",
            action="store_true",
            help="play the owner's whole story around press day, in the demo window at /demo/",
        )

    def handle(self, *args, to: str | None, pace: float, story: bool, **options) -> None:
        if not settings.DEBUG:
            raise CommandError("demo runs only in development, with DJANGO_DEBUG=1")
        if pace < 0:
            raise CommandError("--pace must be 0 or more")
        if story and to:
            raise CommandError("--story plays the console's part to you, so it can't take --to")
        password = ensure_facilitator(os.environ.get("DEMO_PASSWORD"))
        try:
            wait_for_api(API_URL)
            demo = Demo(password=password, to=to, pace=pace, out=sys.stdout)
            poll = 1.0 if pace else 0.2
            if story:
                played = Story(demo)
                played.start()
                played.run(poll=poll)
            else:
                demo.start()
                demo.run(poll=poll)
        except RuntimeError as error:
            raise CommandError(str(error)) from error
        except KeyboardInterrupt:
            self.stdout.write("demo: stopped")
