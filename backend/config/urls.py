from django.http import HttpRequest, JsonResponse
from django.urls import path, re_path

from accounts import views as accounts
from premortems import facilitator_views as facilitating
from premortems import views as premortems
from pressday import views as pressday


def healthz(_request: HttpRequest) -> JsonResponse:
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("healthz", healthz),
    path("api/csrf/", accounts.csrf),
    path("api/auth/me/", accounts.me),
    path("api/auth/sign-in/", accounts.sign_in),
    path("api/auth/sign-out/", accounts.sign_out),
    path("api/owners/", premortems.owners),
    path("api/pre-mortems/", premortems.collection),
    path("api/pre-mortems/<int:pk>/", premortems.detail),
    path("api/pre-mortems/<int:pk>/pledge/", premortems.pledge),
    path("api/pre-mortems/<int:pk>/room/", premortems.room),
    path("api/pre-mortems/<int:pk>/roles/", premortems.roles),
    path("api/pre-mortems/<int:pk>/schedule/", premortems.schedule),
    path("api/facilitating/", facilitating.collection),
    path("api/facilitating/<int:pk>/", facilitating.detail),
    path("api/facilitating/<int:pk>/practice/", facilitating.practice),
    path("api/facilitating/<int:pk>/confirm/", facilitating.confirm),
    path("api/facilitating/<int:pk>/press-day/", facilitating.press_day),
    path("api/invites/<str:token>/", premortems.invite),
    path("api/invites/<str:token>/accept/", premortems.accept_invite),
    path("api/invites/<str:token>/decline/", premortems.decline_invite),
    path("api/press-days/", pressday.collection),
    path("api/press-days/<int:pk>/", pressday.detail),
    path("api/press-days/<int:pk>/advance/", pressday.advance),
    path("api/press-days/<int:pk>/owner/", pressday.owner),
    path("api/press-days/<int:pk>/turn/next/", pressday.turn_next),
    path("api/press-days/<int:pk>/round/close/", pressday.round_close),
    path("api/press-days/<int:pk>/owner-replied/", pressday.owner_replied),
    path(
        "api/press-days/<int:pk>/owner-replied/<int:reply_id>/acknowledge/",
        pressday.acknowledge_reply,
    ),
    path("api/press-days/<int:pk>/board/group/", pressday.group),
    path("api/press-days/<int:pk>/board/split/", pressday.split),
    path("api/press-days/<int:pk>/board/items/<int:item_id>/", pressday.board_item),
    path("api/press-days/<int:pk>/board/questions/", pressday.ask),
    path("api/press-days/<int:pk>/reveal/", pressday.reveal),
    path("api/press-days/<int:pk>/tie-break/", pressday.tie_break),
    path("api/press-days/<int:pk>/carry/", pressday.carry),
    path("api/press-days/<int:pk>/revote/", pressday.revote),
    path("api/press-days/<int:pk>/revote/show/", pressday.revote_show),
    path("api/press-days/<int:pk>/correction/working/", pressday.working),
    path("api/press-days/<int:pk>/correction/<int:item_id>/", pressday.correction_item),
    path("api/press-days/<int:pk>/close/", pressday.close),
    path("api/press-days/<int:pk>/end/", pressday.end),
    path("api/press-days/<int:pk>/contributors/<int:contributor_id>/remove/", pressday.remove),
    path("api/press-days/<int:pk>/contributors/<int:contributor_id>/admit/", pressday.admit),
    path(
        "api/press-days/<int:pk>/contributors/<int:contributor_id>/acknowledge/",
        pressday.acknowledge,
    ),
    path(
        "api/press-days/<int:pk>/contributors/<int:contributor_id>/rejoin-code/",
        pressday.rejoin_code,
    ),
    path("api/join/", pressday.join),
    path("api/phone/", pressday.phone),
    path("api/phone/confidence/", pressday.confidence),
    path("api/phone/notes/", pressday.notes),
    path("api/phone/notes/<int:note_id>/", pressday.note),
    path("api/phone/notes/<int:note_id>/already-said/", pressday.already_said),
    path("api/phone/notes/<int:note_id>/position/", pressday.note_position),
    path("api/phone/turn/", pressday.turn),
    path("api/phone/questions/<int:question_id>/answer/", pressday.answer),
    path("api/phone/votes/", pressday.votes),
    path("api/phone/revote/", pressday.revote_cast),
    path("api/phone/closing/", pressday.closing),
    path("api/phone/owners-call/", pressday.owners_call),
    path("api/phone/editions/", pressday.editions),
    path("api/phone/editions/<int:pk>/", pressday.edition),
    path("api/screen/<str:token>/", pressday.screen),
    # Pages the browser can load directly; the app routes them itself.
    path("join/", pressday.app_page),
    path("screen/<str:token>/", pressday.app_page),
    path("press-days/<int:pk>/", pressday.app_page),
    path("console/", pressday.app_page),
    path("how-it-works/", pressday.app_page),
    path("how-it-works/steps/", pressday.app_page),
    path("story/", pressday.app_page),
    path("sign-in/", pressday.app_page),
    path("account/", pressday.app_page),
    path("home/", pressday.app_page),
    re_path(r"^pre-mortems/", pressday.app_page),
    path("invites/<str:token>/", pressday.app_page),
    re_path(r"^facilitating/", pressday.app_page),
]
