# ===================================================================
# tools/gen_sheets.py — procedural sprite-sheet generator for the
# Tamagotchi pet roster (sprites-v2/).
#
# Draws every pet at 4x supersampling, then box-filters down to clean
# anti-aliased art. Output is one sheet per pet:
#
#     sprites-v2/petN.png   — 512 x 768 px (4 columns x 6 rows)
#
# Cells are 128x128 native; rows top-to-bottom are:
#
#     row 0: dead   row 1: eat    row 2: happy
#     row 3: idle   row 4: walk   row 5: play   row 6: sleep
#
# Columns hold each state's animation frames (unused columns stay fully
# transparent). Keep POSE_COUNTS / ROW_MAP in sync with js/sheet.js.
#
# It also renders the mop-and-bucket cleaning-crew sheet used by the
# clean-up choreography in js/clean-anim.js:
#
#     sprites-v2/cleanCrew.png  — 512 x 384 px (4 columns x 3 rows)
#
#     row 0: walk    row 1: scrub    row 2: joy
#
# Keep CREW_ROWS / CREW_POSES in sync with CREW_SHEET in js/clean-anim.js.
#
# It also renders the XP-gain coin-flip FX sheet used by js/xp-anim.js:
#
#     sprites-v2/xpFx.png    — 512 x 128 px (4 columns x 1 row)
#
# One sequence row ("pop") of a gold coin that springs up, spins edge-on
# mid-air, flips over and twinkles out under star sparkles. Keep XP_ROWS /
# XP_POSES in sync with XP_FX in js/xp-anim.js.
#
# Plus a sheet of shop-item icons used by the item shop & bag in js/shop.js:
#
#     sprites-v2/shopItems.png  — 512 x 256 px (4 columns x 2 rows)
#
# One icon per catalogue entry, read row-major from ITEM_ORDER below; keep it
# in sync with SHOP_ITEMS in js/shop.js.
#
# And finally the bed sprite sheet used by the sleep choreography in
# js/bed-anim.js:
#
#     sprites-v2/bed.png    — 512 x 128 px (4 columns x 1 row)
#
# One "rest" row of four frames: a cozy bed with a pink-trimmed pillow and
# z-bubbles drifting up the foot end. BED_PLACEMENT marks the logical spot
# where a sleeping pet's feet land — keep it in sync with js/bed-anim.js.
#
# And the trampoline that pops in under the pet's feet when Play is pressed —
# used by the bounce show in js/trampoline-anim.js:
#
#     sprites-v2/trampoline.png  — 512 x 128 px (4 columns x 1 row)
#
# One "bounce" row of four phases: taut rest, compressed on landing, rebound
# stretch and a settled ripple. TRAMP_PLACEMENT marks the mat surface the show
# parks under the pet — keep it in sync with js/trampoline-anim.js.
#
# It also renders the emotion thought-bubble sheet shown when the pet ponders —
# which mood to show is picked by js/thought.js from live stats.
#
#     sprites-v2/thoughtBubbles.png  — 512 x 640 px (4 columns x 5 rows)
#
# Rows are neutral / happy / sad / sick / hungry; each row is a four-cell pop
# sequence: emerge → hold → drift & fade → ghost. Keep THOUGHT_EMOTIONS in sync
# with the THOUGHT.rows list in js/thought.js.
#
# It also renders the messes' own sheet — the 💩 piles and their stink wisps,
# which used to be pure CSS shapes (see git history for .poop in style.css):
#
#     sprites-v2/poopSheet.png  — 512 x 256 px (4 columns x 2 rows)
#
# Row 0 holds four pile variants sharing one ground line; js/poop.js picks a
# random column per mess. Row 1 is the stink loop: two wavy trails rising and
# dissipating, with the fades baked into the alpha channel so CSS only steps
# background-position. Keep POOP_ROWS in sync with POOP_SHEET in js/poop.js.
#
# Usage:
#     python tools/gen_sheets.py                 # writes sprites-v2/ (pets + crew + bed + items)
#     python tools/gen_sheets.py --only-crew     # just the cleaning-crew sheet
#     python tools/gen_sheets.py --no-crew       # just the pets, crew & bed
#     python tools/gen_sheets.py --only-xp       # just the XP-coin FX sheet
#     python tools/gen_sheets.py --no-xp         # skip the XP-coin FX sheet
#     python tools/gen_sheets.py --only-items    # just the shop-item icons
#     python tools/gen_sheets.py --no-tramp      # skip the trampoline sheet
#     python tools/gen_sheets.py --only-tramp    # just the trampoline sheet
#     python tools/gen_sheets.py --only-bed      # just the bed sheet
#     python tools/gen_sheets.py --only-thought  # just the thought-bubble sheet
#     python tools/gen_sheets.py --no-thought    # skip the thought-bubble sheet
#     python tools/gen_sheets.py --only-poop     # just the poop & stink sheet
#     python tools/gen_sheets.py --no-poop       # skip the poop & stink sheet
#     python tools/gen_sheets.py --preview DIR   # contact sheets for eyeballing
# ===================================================================

import argparse
import math
import os

from PIL import Image, ImageDraw, ImageFont

SS = 4        # supersampling factor; drawing happens at 512px per cell
CELL = 128    # native cell size in the final sheet
GRID_COLS = 4

ROW_ORDER = ["dead", "eat", "happy", "idle", "walk", "play", "sleep"]
ROW_MAP = {name: i for i, name in enumerate(ROW_ORDER)}

# Animation frames per state (column index -> pose dict). Mirrored by js/sheet.js.
POSES = {
    "dead":  [{}],
    "eat":   [{"mouth": "openO", "food": 1.0},
              {"mouth": "chew", "food": 0.75},
              {"mouth": "smile", "food": 0.5, "crumbs": True}],
    "happy": [{"mouth": "bigSmile", "spark": "big"},
              {"mouth": "bigSmile", "spark": "small"}],
    "idle":  [{},                              # neutral (frozen frame under reduced motion)
              {"eyes": "blink"},
              {"bodyY": 3, "squash": 1.06}],   # tiny bounce squash
    "walk":  [{"bodyY": 2, "squash": 1.08},        # grounded hop — feet planted, body squashed
              {"bodyY": -7}],                       # airborne stride (shadow shrinks automatically)
    "play":  [{"bodyY": 4, "squash": 1.07},                # crouch
              {"bodyY": -11, "mouth": "openO", "streak": True},   # leap
              {"bodyY": -16, "mouth": "openO", "streak": True},   # apex
              {"bodyY": 4, "squash": 1.1}],                # land
    "sleep": [{"eyes": "closed", "z": "small"},
              {"eyes": "closed", "z": "big"}],
}


# ===================== colour helpers =====================

def _full(c):
    """Pad any RGB(A) tuple out to a full RGBA quad."""
    return tuple(c) + (255,) * (4 - len(c))


def mix(a, b, t):
    a, b = _full(a), _full(b)
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(4))


def lighten(c, t):
    return mix(c, (255, 255, 255), t)


def darken(c, t):
    return mix(c, (0, 0, 0), t)


def grayify(c, t=0.55):
    """Blend toward a cool desaturated grey — used for the dead state."""
    target = (138, 146, 162, 255)
    return mix(c, target, t)


# ===================== draw wrapper =====================

class Pen:
    """All coordinates are logical (128x128 cell space); everything is
    multiplied by SS internally so the drawing code stays readable."""

    def __init__(self, img):
        self.img = img
        self.d = ImageDraw.Draw(img)
        self.yoff = 0   # vertical offset for bounce / squash poses

    def _s(self, v):
        return int(round(v * SS))

    def ell(self, cx, cy, rx, ry, col):
        y = cy + self.yoff
        self.d.ellipse([self._s(cx - rx), self._s(y - ry),
                       self._s(cx + rx), self._s(y + ry)], fill=col)

    def rrect(self, x0, y0, x1, y1, rad, col):
        y = self.yoff
        self.d.rounded_rectangle([self._s(x0), self._s(y + y0),
                                  self._s(x1), self._s(y + y1)],
                                  radius=self._s(rad), fill=col)

    def tri(self, pts, col):
        scaled = [(self._s(p[0]), self._s(p[1] + self.yoff)) for p in pts]
        self.d.polygon(scaled, fill=col)

    def line(self, x0, y0, x1, y1, col, w=1.5):
        y = self.yoff
        self.d.line([self._s(x0), self._s(y + y0),
                     self._s(x1), self._s(y + y1)],
                    fill=col, width=max(2, int(round(w * SS))))

    def arc(self, box, a0, a1, col, w=1.5):
        x0, y0, x1, y1 = box
        self.d.arc([self._s(x0), self._s(y0 + self.yoff),
                    self._s(x1), self._s(y1 + self.yoff)],
                   a0, a1, fill=col, width=max(2, int(round(w * SS))))

    def pieslice(self, box, a0, a1, col):
        x0, y0, x1, y1 = box
        self.d.pieslice([self._s(x0), self._s(y0 + self.yoff),
                         self._s(x1), self._s(y1 + self.yoff)], a0, a1, fill=col)

    def star(self, cx, cy, r, col):
        pts = []
        for k in range(8):
            ang = math.pi / 2 * k
            rad = r if k % 2 == 0 else r * 0.38
            pts.append((self._s(cx + rad * math.cos(ang)),
                        self._s(cy + self.yoff + rad * math.sin(ang))))
        self.d.polygon(pts, fill=col)

    def z_letter(self, cx, cy, size, col):
        """Draw a soft 'Z' glyph as three thick strokes."""
        s = size / 2
        w = max(2.0, size * 0.225)
        self.line(cx - s, cy - s, cx + s, cy - s, col, w=w)   # top bar
        self.line(cx + s, cy - s, cx - s, cy + s, col, w=w)   # diagonal
        self.line(cx - s, cy + s, cx + s, cy + s, col, w=w)   # bottom bar


def mirror_pts(pts):
    """Mirror a list of (x, y) points about the sheet centre x=64."""
    return [(128 - x, y) for x, y in pts]


# ===================== pet roster =====================

ROSTER = [
    {"id": "pet1", "name": "Alien",
     "palette": dict(body=(92, 178, 94), accent=(138, 78, 168), light=lighten((92, 178, 94), .45)),
     "features": dict(antenna=True)},

    {"id": "pet2", "name": "Bunny",
     "palette": dict(body=(243, 231, 227), accent=(238, 165, 176), light=lighten((243, 231, 227), .5)),
     "features": dict(ears="tall")},

    {"id": "pet3", "name": "Cat",
     "palette": dict(body=(240, 156, 62), accent=darken((240, 156, 62), .35), light=lighten((240, 156, 62), .5)),
     "features": dict(ears="pointy")},

    {"id": "pet4", "name": "Dog",
     "palette": dict(body=(223, 178, 116), accent=darken((223, 178, 116), .35), light=lighten((223, 178, 116), .55)),
     "features": dict(ears="floppy", muzzle=True)},

    {"id": "pet5", "name": "Dino",
     "palette": dict(body=(64, 190, 150), accent=darken((64, 190, 150), .32), light=lighten((64, 190, 150), .5)),
     "features": dict(spikes=True)},

    {"id": "pet6", "name": "Fox",
     "palette": dict(body=(227, 121, 64), accent=darken((227, 121, 64), .35), light=lighten((227, 121, 64), .6)),
     "features": dict(ears="pointy", chest=True)},

    {"id": "pet7", "name": "Hamster",
     "palette": dict(body=(239, 170, 152), accent=darken((239, 170, 152), .35), light=lighten((239, 170, 152), .6)),
     "features": dict(cheeks="big")},

    {"id": "pet8", "name": "Penguin (Peguin)",
     "palette": dict(body=(52, 70, 110), accent=darken((52, 70, 110), .35), light=None,
                     belly=(250, 247, 238), beak=(244, 168, 60)),
     "features": dict(penguin=True)},

    {"id": "pet9", "name": "Dragon",
     "palette": dict(body=(151, 110, 205), accent=darken((151, 110, 205), .35), light=lighten((151, 110, 205), .6)),
     "features": dict(wings=True, horns=True)},
]


# ===================== drawing =====================

DEAD_ACCENT = (152, 72, 90)   # dull reddish-grey used for X eyes & dead mouths


def draw_face(pen, c, d):
    eyes = d.get("eyes", "open")
    ec = c["eye"]

    if eyes == "dead":
        for ex in (50, 78):                     # X eyes
            pen.line(ex - 3, 56, ex + 3, 64, DEAD_ACCENT, w=2)
            pen.line(ex + 3, 56, ex - 3, 64, DEAD_ACCENT, w=2)
        pen.line(58, 78, 70, 78, DEAD_ACCENT, w=2)   # flat mouth
        return

    if eyes == "open":
        for ex in (50, 78):
            pen.ell(ex, 60, 3.2, 4, ec)
            pen.ell(ex - 1, 58.5, 1.2, 1.2, (255, 255, 255, 230))
    elif eyes == "blink":
        for ex in (50, 78):
            pen.line(ex - 3.5, 61, ex + 3.5, 61, ec)
    elif eyes == "closed":
        for x0 in (45, 73):                     # gentle downward lids
            pen.arc((x0, 55, x0 + 10, 63), 30, 150, ec, w=1.8)

    mouth = d.get("mouth", "smile")
    if mouth == "smile":
        pen.arc((57, 73, 71, 85), 30, 150, c["mouth"], w=1.6)
    elif mouth == "bigSmile":
        pen.pieslice((53, 71, 75, 92), 25, 155, c["mouth"])
        pen.ell(64, 87, 3.6, 2.2, mix(c["mouth"], (255, 150, 170, 255), .55))
    elif mouth == "openO":
        pen.ell(64, 79, 3.6, 3, c["mouth"])
    elif mouth == "chew":
        pen.ell(64, 79, 2.8, 2.3, c["mouth"])


def draw_body(pen, c, d):
    # Note: vertical bounce (d["bodyY"]) is applied by Pen.yoff, not here.
    sy = d.get("squash", 1.0)   # >1 squashes vertically (crouch/land frames)
    rx, ry = 25 / sy, 30 * sy
    pen.ell(64, 72, rx, ry, c["body"])
    pen.ell(64, 82, 16 / sy, 11 * sy, c["light"])


def draw_features(pen, c, d, features):
    if features.get("antenna"):                 # alien: stalks + orb antennae
        ac = c["accent"]
        for stalk_x, orb_x in ((54, 47), (74, 81)):
            pen.line(stalk_x, 46, orb_x - (3 if orb_x < 64 else -3), 22, darken(ac, .15))
            pen.ell(orb_x, 20, 5.5, 5.5, ac)
            pen.ell(orb_x - 1.8, 18.3, 1.7, 1.7, lighten(ac, .75))

    ear_style = features.get("ears")
    if ear_style == "tall":                      # bunny: long ears, pink inner
        for x0, x1 in ((40, 52), (76, 88)):
            pen.rrect(x0, 8, x1, 50, 6, c["body"])
            pen.rrect(x0 + 3.5, 14, x1 - 3.5, 46, 3, c["accent"])
    elif ear_style == "pointy":                 # cat / fox: pointed ears, dark inner
        outer = [(38, 58), (47, 22), (56, 54)]
        pen.tri(outer, c["body"])
        pen.tri(mirror_pts(outer), c["body"])
        inner = [(41, 54), (47, 30), (53, 51)]
        pen.tri(inner, darken(c["accent"], .1))
        pen.tri(mirror_pts(inner), darken(c["accent"], .1))
    elif ear_style == "floppy":                 # dog: droopy rounded ears
        pen.ell(35, 52, 6, 9, darken(c["body"], .18))
        pen.ell(93, 52, 6, 9, darken(c["body"], .18))

    if features.get("muzzle"):                  # dog cream muzzle patch
        pen.ell(64, 77, 10, 8, c["light"])

    if features.get("chest"):                   # fox lighter chest
        pen.ell(64, 95, 9, 7, c["light"])

    if features.get("spikes"):                  # dino back spikes
        for cx in (48, 64, 80):
            pen.tri([(cx - 4, 36), (cx, 16), (cx + 4, 36)], c["accent"])

    if features.get("wings"):                   # dragon wing stubs
        wing = [(9, 58), (30, 50), (38, 66), (14, 72)]
        pen.tri(wing, darken(c["body"], .1))
        pen.tri(mirror_pts(wing), darken(c["body"], .1))

    if features.get("horns"):                   # dragon horn nubs
        horn = [(55, 48), (58, 32), (61, 48)]
        pen.tri(horn, lighten(c["accent"], .5))
        pen.tri(mirror_pts(horn), lighten(c["accent"], .5))


def draw_penguin(pen, c, d):
    dead = d.get("eyes", "open") == "dead"

    pen.ell(64, 72, 25, 30, c["body"])           # dark round body
    for x in (38, 90):                             # flipper nubs
        pen.rrect(x - 3, 56, x + 3, 84, 3, darken(c["body"], .1))
    pen.ell(64, 76, 18, 20, c["belly"])           # white belly

    eyes = d.get("eyes", "open")
    for ex in (51, 77):                             # eye patches
        pen.ell(ex, 56, 5, 5, c["belly"])
        if eyes == "dead":
            pen.line(ex - 3.2, 53, ex + 3.2, 61, DEAD_ACCENT, w=2)
            pen.line(ex + 3.2, 53, ex - 3.2, 61, DEAD_ACCENT, w=2)
        elif eyes in ("blink", "closed"):
            pen.line(ex - 3, 57, ex + 3, 57, c["eye"])
        else:                                         # pupil + highlight
            pen.ell(ex, 56, 2.2, 2.4, c["eye"])
            pen.ell(ex - 1, 55, .8, .8, (255, 255, 255, 230))

    pen.tri([(60, 61), (68, 61), (64, 70)],
            grayify(c["beak"]) if dead else c["beak"])           # orange beak

    feet = grayify(c["beak"], .5) if dead else c["beak"]         # orange feet
    for fx in (50, 78):
        pen.ell(fx, 112, 6, 3.4, feet)


def draw_pose_extras(pen, d):
    # Food berry (eat), sparkles (happy), z bubbles (sleep), streaks (play).
    # These float above the ground, so they ignore the bounce offset.
    pen.yoff = 0

    if d.get("food") is not None:
        s = d["food"]
        cx, cy = 71, 82
        pen.ell(cx, cy, 5 * s + .4, 5 * s + .4, (214, 44, 62))
        pen.ell(cx - 1.5, cy - 1.5, max(.6, 1.7 * s), max(.6, 1.7 * s), lighten((214, 44, 62), .6))
        pen.tri([(cx + 3, cy - 4), (cx + 8, cy - 9), (cx + 11, cy - 2)], (106, 173, 82))
        if d.get("crumbs"):
            for px, py in ((75, 91), (78, 92), (71, 91)):
                pen.ell(px, py, .6, .6, (158, 48, 62))

    if d.get("spark"):
        r = 3.4 if d["spark"] == "big" else 2.0
        for sx, sy, sr in ((40, 36, r), (88, 40, r * .85), (28, 62, r * .7)):
            pen.star(sx, sy, sr, (255, 219, 92))
            pen.ell(sx, sy, max(.5, sr * .32), max(.5, sr * .32), (255, 255, 255, 240))

    if d.get("z"):
        zc = (176, 208, 240)
        if d["z"] == "small":
            pen.z_letter(84, 42, 3.4, zc)
        else:
            pen.z_letter(91, 30, 5.4, lighten(zc, .08))
            pen.z_letter(84, 47, 3.2, darken(zc, .12))

    if d.get("streak"):
        for x in (36, 92):
            pen.line(x, 96, x, 104, (204, 222, 250, 130), w=1.4)


def draw_shadow(pen, d):
    pen.yoff = 0   # the shadow stays on the ground while the body bounces
    if d.get("dead"):
        return
    jump = max(0.0, -d.get("bodyY", 0))
    sx = max(.35, 1 - jump / 50)
    alpha = int(max(24, 80 - jump * 3))
    pen.ell(64, 117, 26 * sx, 4.5, (58, 70, 95, alpha))


# ===================== cleaning crew (mop & bucket) =====================
# Sprites for the clean-up choreography in js/clean-anim.js — same grid
# rules as the pets, just a smaller sheet. The mop head is planted at
# logical (80, 100): js/clean-anim.js maps that point onto whatever pile
# it is scrubbing when it displays this frame (see CREW_SHEET there).

CREW_ROWS = ["walk", "scrub", "joy"]     # keep in sync with CREW_SHEET.rows
CREW_ROW_MAP = {name: i for i, name in enumerate(CREW_ROWS)}

CREW_POSES = {
    "walk":  [{"lift": 2}, {"lift": -9}, {"lift": -14}, {"lift": 2}],   # hop cycle
    "scrub": [{"swish": -1}, {"swish": 1}, {"swish": 0, "spark": True}], # sweep left / right / flourish
    "joy":   [{}, {"lift": -8, "spark": True}, {"lift": -2}, {}],        # victory bounce
}

CREW_COLORS = dict(
    wood=(165, 118, 78), knob=(201, 142, 96), knobShine=lighten((201, 142, 96), .35),
    tuft=(238, 242, 244), tuftShade=(203, 212, 217), metal=(205, 212, 219),
    bucket=(59, 116, 204), rim=(42, 90, 149), stripe=(127, 176, 232),
    foam=(255, 255, 255), spark=lighten((255, 219, 92), .1),
)

MOP_BASE = (80.0, 100.0)    # where the stick meets its head — the sheet's ground anchor
STICK_TOP = (80.0, 46.0)    # knob centre before any tilt
SWISH_MAX_DEG = 34


def crew_poly(pen, pts, col):
    """Pen has no generic polygon helper, so crews get their own."""
    pen.d.polygon([(pen._s(x), pen._s(y + pen.yoff)) for x, y in pts], fill=col)


def draw_crew_shadow(pen, d):
    pen.yoff = 0   # grounded like every other pet's shadow
    jump = max(0.0, -d.get("lift", 0))
    sx = max(.35, 1 - jump / 40)
    alpha = int(max(26, 78 - jump * 3))
    pen.ell(50, 105, 30 * sx, 4.5, (58, 70, 95, alpha))


def draw_crew_bucket(pen):
    c = CREW_COLORS
    crew_poly(pen, [(6, 66), (38, 66), (30, 98), (14, 98)], c["bucket"])   # trapezoid body
    pen.rrect(3, 62, 41, 70, 4, c["rim"])                                   # rim bar
    crew_poly(pen, [(12, 72), (17, 72), (16, 88), (13, 88)], c["stripe"])   # light side stripe
    pen.ell(14, 52, 4.5, 4.5, c["foam"])                                    # suds drifting off the rim
    pen.ell(26, 46, 3, 3, c["foam"])
    pen.ell(20, 58, 2.5, 2.5, lighten(c["bucket"], .25))                    # bubble highlight


def draw_crew_mop(pen, d):
    c = CREW_COLORS
    bx, by = MOP_BASE

    # Tilt the stick (and its knob) around the head base during a scrub stroke
    swish = math.radians(d.get("swish", 0) * SWISH_MAX_DEG)
    dx, dy = STICK_TOP[0] - bx, STICK_TOP[1] - by   # straight up at rest: (0, -54)
    nx, ny = bx + dx * math.cos(swish) - dy * math.sin(swish), \
             by + dx * math.sin(swish) + dy * math.cos(swish)

    pen.line(bx, by, nx, ny, c["wood"], w=3)                       # stick
    pen.ell(nx, ny, 6, 5, c["knob"])                               # knob grip
    pen.ell(nx - 1.6, ny - 1.6, 2, 2, c["knobShine"])

    pen.rrect(bx - 10, by - 5, bx + 10, by + 2, 2, c["metal"])      # metal band on the head
    pen.rrect(bx - 7, by - 3, bx + 7, by, 1.5, darken(c["metal"], .18))

    # Chunky jagged tuft: flat top at the band, ragged hem of strands below
    strand_xs = [-14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5, 14]
    strand_ys = [3, 8, 4, 9, 5, 10, 6, 8, 3]
    pts = [(bx - 14, by + 2), (bx + 14, by + 2)]
    pts += [(bx + x, by + 2 + h) for x, h in zip(strand_xs[::-1], strand_ys[::-1])]
    crew_poly(pen, pts, c["tuft"])

    # Darker strands carved into the tuft for depth
    for x, h in ((-7, 4), (0, 5), (7, 6)):
        pen.line(bx + x, by + 3, bx + x, by + 2 + h - 1.5, c["tuftShade"], w=1)

    if d.get("swish"):   # speed streaks trailing the sweep
        for sx in ((bx - 20) if d["swish"] < 0 else (bx + 20),):
            pen.line(sx, by + 4, sx + (-6 if d["swish"] < 0 else 6), by + 13,
                     (255, 255, 255, 110), w=1.4)

    if d.get("spark"):   # gold sparkle over a freshly cleaned spot / victory hop
        pen.star(bx + 12, by - 30, 4.6, c["spark"])
        pen.ell(bx + 12, by - 30, 1.8, 1.8, (255, 255, 255, 230))
        pen.star(bx - 10, by - 40, 3.2, c["spark"])


def render_crew_cell(pose):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)

    d = pose
    draw_crew_shadow(pen, d)

    pen.yoff = d.get("lift", 0)   # the whole crew bounces together; shadow stays put
    draw_crew_bucket(pen)
    draw_crew_mop(pen, d)

    return img.resize((CELL, CELL), Image.BOX)


def make_crew_sheet():
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(CREW_ROWS) * CELL), (0, 0, 0, 0))
    for state in CREW_ROWS:
        row = CREW_ROW_MAP[state]
        for col, pose in enumerate(CREW_POSES.get(state, [{}])[:GRID_COLS]):
            cell = render_crew_cell(pose).resize((CELL, CELL), Image.BOX)
            sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


# ===================== XP-gain coin flip FX =====================
# Frames for the "you earned XP!" show in js/xp-anim.js: a gold coin springs
# up above the pet's head, spins edge-on mid-air, flips over and twinkles out
# under star sparkles. Same grid rules as the pets & crew, one sequence row.

XP_ROWS = ["pop"]            # keep in sync with XP_FX.rows in js/xp-anim.js
XP_ROW_MAP = {name: i for i, name in enumerate(XP_ROWS)}

XP_POSES = {
    "pop": [
        {"phase": "emerge"},   # small coin peeking out of the bottom edge
        {"phase": "spring"},   # edge-on spin, rising on a streak of trails
        {"phase": "flip"},     # mid-air flip with a soft glow ring + side sparks
        {"phase": "twinkle"},  # full-face coin under a crown of star sparkles
    ],
}

XP_COLORS = dict(
    coin=(226, 183, 44),            # shop-gold coin face — matches the BUY keys & energy bolt
    coinLight=lighten((226, 183, 44), .45),
    coinShine=(255, 227, 130),      # bright specular / edge-on shine stripe
    rim=darken((226, 183, 44), .30),        # darker outer ring for depth
    halo=(255, 219, 92, 60),                # soft glow disc behind the bright frames
    spark=(255, 219, 92),           # same gold as the happy poses' star sparks
    streak=(255, 219, 92, 96),       # rising motion trails beneath a hop
)

# Per-phase geometry: where the coin sits and how wide it reads. "spring" is
# drawn edge-on (tall & thin) so the sequence reads as a real flip. Sizes are
# tuned for the in-game display scale — see XP_FX.sizePx in js/xp-anim.js.
XP_GEO = {
    "emerge":  dict(cx=64, cy=92, rx=10.0, ry=8.0),
    "spring":  dict(cx=64, cy=74, rx=5.0, ry=17.0),
    "flip":    dict(cx=64, cy=58, rx=16.0, ry=13.0),
    "twinkle": dict(cx=64, cy=44, rx=15.0, ry=13.0),
}


def draw_xp_coin(pen, d):
    c = XP_COLORS
    g = XP_GEO[d.get("phase", "emerge")]
    cx, cy, rx, ry = g["cx"], g["cy"], g["rx"], g["ry"]

    if d.get("phase") in ("flip", "twinkle"):   # soft halo behind the bright frames
        pen.ell(cx, cy, rx + 6, ry + 6, c["halo"])

    pen.ell(cx, cy, rx + 1, ry + 1, c["rim"])  # darker edge ring -> depth
    pen.ell(cx, cy, rx, ry, c["coin"])         # coin face

    if d.get("phase") == "spring":             # edge-on: shine stripe down the middle
        pen.line(cx, cy - ry + 2, cx, cy + ry - 2, c["coinShine"], w=1.4)
    else:                                      # specular dot up top-left of the face
        pen.ell(cx - rx * .35, cy - ry * .4, max(.8, rx * .26), max(.8, ry * .22), c["coinShine"])

    if d.get("phase") == "emerge":             # little glints as it peeks out
        for sx, sy in ((46, 100), (82, 97)):
            pen.ell(sx, sy, 1.0, 1.0, c["spark"])

    if d.get("phase") == "spring":             # rising speed streaks below the coin
        for sx in (55, 73):
            pen.line(sx, cy + ry + 3, sx - 2, cy + ry + 14, c["streak"], w=1.4)

    if d.get("phase") == "flip":               # two side sparks while it turns over
        for sx, sy in ((43, 50), (85, 47)):
            pen.star(sx, sy, 3.2, c["spark"])
            pen.ell(sx, sy, 1.1, 1.1, (255, 255, 255, 235))

    if d.get("phase") == "twinkle":            # crown of star sparkles overhead
        for sx, sy, sr in ((40, 30, 4.2), (88, 28, 4.2), (64, 21, 3.4)):
            pen.star(sx, sy, sr, c["spark"])
            pen.ell(sx, sy, max(.5, sr * .3), max(.5, sr * .3), (255, 255, 255, 235))


def render_xp_cell(pose):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)
    draw_xp_coin(pen, pose)   # pure FX — no grounded shadow needed for a floating coin
    return img.resize((CELL, CELL), Image.BOX)


def make_xp_sheet():
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(XP_ROWS) * CELL), (0, 0, 0, 0))
    for state in XP_ROWS:
        row = XP_ROW_MAP[state]
        for col, pose in enumerate(XP_POSES.get(state, [{}])[:GRID_COLS]):
            cell = render_xp_cell(pose)
            sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


# ===================== comfy bed (sleep choreography) =====================
# The bed that pops in beside the pet when Sleep is pressed — js/bed-anim.js
# walks the pet onto it. Same soft flat-shaded look as everything else, drawn
# into a single 4-column "rest" row: each cell breathes gently with z-bubbles
# drifting up off the foot (right) end of the mattress.

BED_ROWS = ["rest"]            # keep in sync with BED_SHEET.rows in js/bed-anim.js
BED_ROW_MAP = {name: i for i, name in enumerate(BED_ROWS)}
BED_FRAME_COUNT = 4            # cells per row — one z-bubble cluster each

# Placement contract with js/bed-anim.js — every number here must match its
# constants. The scene previews below are rendered with these exact offsets so
# you can see what the in-game show will look like before pressing Sleep.
BED_PLACEMENT = dict(
    bedFramePx=120,       # display size of one bed-sheet cell (BED_SHEET.framePx)
    petDisplayPx=100,     # WALK.spriteSize — the roaming sprite's screen size
    sleepSpot=(92, 84),   # logical spot on this cell where the pet's anchor lands:
                          # x = right of the pillow on bare mattress, y = mid-slab so the
                          # belly sinks in rather than the feet hovering above it.
                          # Must match BED_SLEEP_SPOT in js/bed-anim.js.
    anchorY=96,           # native y in the PET cell that gets placed on sleepSpot's surface
                          # (must match PET_ANCHOR_Y in js/bed-anim.js); x is always cell-centre 64
)

BED_COLORS = dict(
    mattress=(172, 204, 232),        # same blue as the shop icon's comfy bed
    seam=darken((172, 204, 232), .12),
    topSheen=lighten((172, 204, 232), .30),
    pillowRim=(238, 165, 176),       # pink trim, same as the shop icon
    pillowFace=(250, 247, 242),
    wood=(172, 120, 78),             # stubby legs
    woodLight=lighten((172, 120, 78), .22),
    z=(176, 208, 240),               # sleep-bubble blue
)


def draw_bed(pen, frame):
    c = BED_COLORS

    # Grounding shadow — the bed stands on the LCD floor like everything else
    pen.ell(64, 121, 58, 6, (58, 70, 95, 68))

    # Two stubby wooden legs under the mattress
    for lx in (22, 90):
        pen.rrect(lx, 94, lx + 14, 117, 4, c["wood"])
        pen.rrect(lx + 3.5, 98, lx + 10.5, 113, 2, c["woodLight"])

    # Mattress slab: soft blue top, darker lower seam, sheen band along the top edge
    pen.rrect(8, 68, 120, 98, 11, c["mattress"])
    pen.rrect(8, 87, 120, 94, 6, c["seam"])
    pen.rrect(13, 70, 115, 76, 4, c["topSheen"])

    # Pillow propped at the head (left) end — pink rim with a fluffy white middle
    pen.rrect(20, 52, 66, 80, 13, c["pillowRim"])
    pen.rrect(23.5, 55.5, 62.5, 76.5, 10, c["pillowFace"])

    # Z-bubbles drift up the foot (right) end; a different cluster per frame.
    # Placed clear of the sleeping pet, whose head rides this spot's surface.
    if frame == 0:
        pen.z_letter(115, 34, 2.6, c["z"])
    elif frame == 1:
        pen.z_letter(119, 28, 3.6, lighten(c["z"], .05))
        pen.ell(111, 42, 1.3, 1.3, darken(c["z"], .12))   # little bubble trailing behind
    elif frame == 2:
        pen.z_letter(116, 21, 4.4, lighten(c["z"], .08))
        pen.z_letter(122, 35, 2.2, darken(c["z"], .10))
    else:
        pen.z_letter(118, 14, 3.6, lighten(c["z"], .06))
        pen.ell(124, 27, 1.5, 1.5, c["z"])


def render_bed_cell(frame):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)
    draw_bed(pen, frame)
    return img.resize((CELL, CELL), Image.BOX)


def make_bed_sheet():
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(BED_ROWS) * CELL), (0, 0, 0, 0))
    row = BED_ROW_MAP[BED_ROWS[0]]
    for col in range(GRID_COLS):
        cell = render_bed_cell(col % BED_FRAME_COUNT).resize((CELL, CELL), Image.BOX)
        sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


def make_bed_scene_preview(pet, path):
    """Composite check image: a pet from this roster sleeping on the bed at
    exactly the offsets js/bed-anim.js will use. Rendered with BED_PLACEMENT so
    what you see here is where the in-game show will land — nudge sleepSpot /
    anchorY until it sits right, then mirror in JS."""
    # Pet landing spot — mirrors petSpotOnBed() in js/bed-anim.js exactly:
    # the pet's native anchor (cell-centre x, PET_ANCHOR_Y down) lands on sleepSpot
    p = BED_PLACEMENT  # noqa: keep referenced here as the single source of truth
    bed_k = p["bedFramePx"] / CELL      # bed-sheet cell -> screen scale
    pet_k = p["petDisplayPx"] / CELL    # pet-sheet cell -> screen scale

    img = Image.new("RGBA", (340, 250), (192, 201, 164, 255))   # LCD-green backdrop

    # Park the bed mid-frame (the JS clamps this against the real screen bounds)
    bedx, bedy = 70.0, 46.0
    bed_disp = render_bed_cell(0).resize((p["bedFramePx"], p["bedFramePx"]), Image.BOX)
    img.paste(bed_disp, (int(round(bedx)), int(round(bedy))), bed_disp)

    pet_x = bedx + p["sleepSpot"][0] * bed_k - 64 * pet_k
    pet_y = bedy + p["sleepSpot"][1] * bed_k - p["anchorY"] * pet_k

    sleep_img = render_cell(pet, "sleep", {"eyes": "closed"}).resize((CELL, CELL), Image.BOX)
    pet_disp = sleep_img.resize((p["petDisplayPx"], p["petDisplayPx"]), Image.LANCZOS)
    img.paste(pet_disp, (int(round(pet_x)), int(round(pet_y))), pet_disp)

    img.save(path)


# ===================== trampoline (Play bounce show) =====================
# The trampoline that pops in under the pet's feet when Play is pressed —
# js/trampoline-anim.js squash-bounces the pet on it while the play-row sprite
# animation loops above. Same soft flat-shaded look as everything else, drawn
# into a single 4-column "bounce" row:
#
#     col 0: taut rest              col 1: compressed on landing (squash)
#     col 2: rebound stretch        col 3: settled ripple
#
# Keep TRAMP_ROWS in sync with TRAMP_SHEET.rows in js/trampoline-anim.js.

TRAMP_ROWS = ["bounce"]          # keep in sync with TRAMP_SHEET.rows in js/trampoline-anim.js
TRAMP_ROW_MAP = {name: i for i, name in enumerate(TRAMP_ROWS)}
TRAMP_FRAME_COUNT = 4           # cells per row — one bounce phase each

# Placement contract with js/trampoline-anim.js — every number here must match
# its constants. The show parks the mat surface (landSpot, sheet-cell coordinates)
# TRAMP.hoverPx BELOW the pet's foot line, so the pet bounces ABOVE the
# trampoline instead of standing on it; TRAMP_ANCHOR_Y is the native y in a PET
# cell measured from its feet — same convention as the bed's BED_SLEEP_SPOT /
# PET_ANCHOR_Y. x is always the cell centre (64).
TRAMP_PLACEMENT = dict(
    trampFramePx=112,      # display size of one trampoline-sheet cell (TRAMP_SHEET.framePx)
    petDisplayPx=100,      # WALK.spriteSize — the roaming sprite's screen size
    landSpot=(64, 70),     # logical point on this cell marking the mat surface:
                          # x = mat centre-line, y just above the taut mat surface.
                          # Must match TRAMP_LAND_SPOT in js/trampoline-anim.js.
    anchorY=96,            # native y in a PET cell measured from its feet (must match
                          # TRAMP_ANCHOR_Y); same convention as BED's PET_ANCHOR_Y
    hoverPx=12,            # air gap between the pet's foot line and the mat surface —
                          # must match TRAMP.gapPx in js/trampoline-anim.js
)

TRAMP_COLORS = dict(
    mat=(238, 116, 92),        # coral-red safety mat — pops against the LCD green
    rim=darken((238, 116, 92), .30),
    sheen=lighten((238, 116, 92), .26),
    metal=(150, 162, 178),     # spring coils & rubber feet
    metalLight=lighten((150, 162, 178), .28),
    dust=(196, 204, 214, 130),
)


def draw_tramp_spring(pen, x, top, bottom):
    """One coil spring as a zig-zag stroke from (x, top) down to (x, bottom)."""
    span = bottom - top
    if span <= 2:
        pen.line(x, top, x, bottom, TRAMP_COLORS["metal"], w=2)
        return
    steps = max(3, int(span // 8))
    px, py = x + 3, top
    for i in range(steps):
        nx = x - 3 if (i % 2) else x + 3
        ny = top + span * (i + 1) / steps
        pen.line(px, py, nx, ny, TRAMP_COLORS["metal"], w=2)
        px, py = nx, ny


def draw_trampoline(pen, frame):
    c = TRAMP_COLORS

    # Grounding shadow — same footprint the bed and cleaning crew sit on
    pen.ell(64, 122, 55, 6, (58, 70, 95, 68))

    if frame == 0:      # taut rest — coils at full length under a flat mat
        mat_cy, mat_rx, mat_ry = 73, 52, 8
        spring_top, spring_bottom = 82, 110
    elif frame == 1:    # compressed on landing — mat pancaked between the coils
        mat_cy, mat_rx, mat_ry = 87, 57, 5
        spring_top, spring_bottom = 94, 110
    elif frame == 2:    # rebound stretch — the mat's been pushed skyward
        mat_cy, mat_rx, mat_ry = 56, 54, 7
        spring_top, spring_bottom = 50, 110
    else:               # settled ripple — a touch high with faint vibration specks
        mat_cy, mat_rx, mat_ry = 71, 52, 8
        spring_top, spring_bottom = 80, 110

    # Rubber feet under each spring column
    for lx in (13, 42, 86, 115):
        pen.rrect(lx - 4, 110, lx + 4, 117, 2, c["metalLight"])

    # Springs: four coils hugging the rim's underside — drawn first so the mat
    # covers their tops and only the working length shows between mat and feet
    for lx in (13, 42, 86, 115):
        draw_tramp_spring(pen, lx, spring_top, 110)

    # Rim ring first, then the mat on top of it — leaves a darker outline band
    pen.ell(64, mat_cy, mat_rx + 2, mat_ry + 2, c["rim"])
    pen.ell(64, mat_cy, mat_rx, mat_ry, c["mat"])

    # Sheen across the upper half of the mat so it reads as padded, not flat paint
    pen.ell(64, mat_cy - max(2, mat_ry // 2), int(mat_rx * .78), max(2, int(mat_ry * .5)), c["sheen"])

    if frame == 1:      # little impact puffs beside the feet where the coils land
        for lx in (23, 105):
            pen.ell(lx, 107, 3.2, 2, c["dust"])

    if frame == 2:      # two little up-streaks flanking the rebound
        for sx in (28, 100):
            pen.line(sx, mat_cy + 16, sx, mat_cy + 7, (255, 255, 255, 120), w=1.6)

    if frame == 3:      # three specks still dancing on the settled surface
        for px in (48, 62, 78):
            pen.ell(px, mat_cy - 5, 1.4, 1.0, lighten(c["mat"], .5))


def render_tramp_cell(frame):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)
    draw_trampoline(pen, frame)
    return img.resize((CELL, CELL), Image.BOX)


def make_tramp_sheet():
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(TRAMP_ROWS) * CELL), (0, 0, 0, 0))
    row = TRAMP_ROW_MAP[TRAMP_ROWS[0]]
    for col in range(GRID_COLS):
        cell = render_tramp_cell(col % TRAMP_FRAME_COUNT).resize((CELL, CELL), Image.BOX)
        sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


def make_tramp_scene_preview(pet, path):
    """Composite check image: a pet standing on the trampoline at exactly the
    offsets js/trampoline-anim.js will use. Rendered with TRAMP_PLACEMENT so
    what you see here is where the in-game show will land — nudge landSpot /
    anchorY until it sits right, then mirror in JS."""
    p = TRAMP_PLACEMENT  # noqa: keep referenced here as the single source of truth
    k = p["trampFramePx"] / CELL      # trampoline-sheet cell -> screen scale
    pet_k = p["petDisplayPx"] / CELL   # pet sheet-cell -> screen scale

    img = Image.new("RGBA", (340, 250), (192, 201, 164, 255))   # LCD-green backdrop

    # Park the trampoline mid-frame (the JS clamps this against the real screen bounds)
    tx, ty = 70.0, 38.0
    tramp_disp = render_tramp_cell(0).resize((p["trampFramePx"], p["trampFramePx"]), Image.BOX)
    img.paste(tramp_disp, (int(round(tx)), int(round(ty))), tramp_disp)

    # Pet hovers hoverPx above the mat surface — same placement math js/trampoline-anim.js does
    pet_x = tx + p["landSpot"][0] * k - 64 * pet_k
    pet_y = ty + p["landSpot"][1] * k - p["anchorY"] * pet_k - p["hoverPx"]

    ready_img = render_cell(pet, "play", POSES["play"][0]).resize((CELL, CELL), Image.BOX)
    pet_disp = ready_img.resize((p["petDisplayPx"], p["petDisplayPx"]), Image.LANCZOS)
    img.paste(pet_disp, (int(round(pet_x)), int(round(pet_y))), pet_disp)

    img.save(path)


# ===================== messes & stink (poop sheet) =====================
# Replaces the old pure-CSS .poop pile with real Pillow art, and adds a row of
# animated wisps for its stink. One 4 x 2 grid in sprites-v2/poopSheet.png:
#
#     row 0 "pile" : four pile variants (classic, squashed-wide, tall-narrow,
#                    small-with-crumbs) sharing one ground line; js/poop.js picks
#                    a random column per mess so no two look identical.
#     row 1 "stink": two wavy trails that rise and fade out across four frames —
#                    exactly like the old stinkRise keyframes, except with the
#                    fades baked straight into the alpha channel (like the
#                    thought bubbles) so CSS only steps background-position.
#
# Every cell displays at POOP_SHEET.cellPx on screen — js/poop.js and .poop /
# .poop-stink in style.css both carry that number, keep all three files in
# sync (background-size scales a whole sheet uniformly, so mixed display sizes
# would distort the art). The anchoring contract — where each row's art sits
# inside its cell so the two rows line up when composited — is spelled out in
# the constants below and mirrored in those files' comments.

POOP_ROWS = ["pile", "stink"]      # keep in sync with POOP_SHEET.rows in js/poop.js
POOP_ROW_MAP = {name: i for i, name in enumerate(POOP_ROWS)}
STINK_FRAMES = 4                  # cells per stink row — one full loop cycle

# Same brown as the old CSS pile (#5c4630), with every shade derived the way
# the rest of this file derives them; the wisp stroke keeps the old SVG's #5c4a33.
POOP_COLORS = dict(
    base=(92, 70, 48),
    light=lighten((92, 70, 48), .20),
    specLight=lighten((92, 70, 48), .55),
    crumb=darken((92, 70, 48), .30),
    stink=(92, 74, 51),           # the old stink-Rise SVG's stroke color
)

# One blob stack per pile variant. Every blob is (cx, cy, rx, ry); variants all
# land on the same ground line so js/poop.js can anchor the cell identically
# regardless of which column it picks. Optional keys: "tail" — the little flick
# that makes a pile read as classic 💩 rather than plain rocks; "crumbs" — a
# scatter of specks around the base.
PILE_VARIANTS = [
    dict(bottom=(64, 93, 25, 13), middle=(62.5, 80, 17, 10), top=(64.5, 68, 11.5, 8),
         tail=[(71, 63), (80, 50), (75.5, 69)]),
    dict(bottom=(64, 95, 28, 10), middle=(63, 86, 20, 7)),
    dict(bottom=(64, 95, 19, 11), middle=(63.5, 78, 13.5, 9), top=(64, 62, 9.5, 7)),
    dict(bottom=(64, 98, 17, 8.5), middle=(63, 88, 12, 6.5),
         crumbs=[(41, 106), (90, 105), (52, 111), (78, 110)]),
]

# The two stink trails: footings straddle the pile's footprint so each wisp
# rises right off the mound. STINK_BASE_Y is the composited anchor — at
# POOP_SHEET.cellPx its bases land just above the tallest pile tops when the
# row-1 child is parked bottom-aligned over the pile (see .poop-stink).
STINK_WISP_X = (52, 80)
STINK_BASE_Y = 54           # native y where each trail starts — see above
STINK_RISE_PER_FRAME = 6    # native px each wisp climbs per loop frame
STINK_SWAY_AMP = (3.2, 6.0) # sway amplitude grows as the trail rises
STINK_STROKE = (3.6, 2.3)   # stroke radius tapers base → crest (native px) —
                           # at cellPx that's ~2.5px on screen, like the old SVG
STINK_WISP_LEN = 32         # native px a trail is drawn to — base → crest

# Trail phases: the second wisp is half a cycle behind, so at least one is
# always mid-flight — like the two independently-delayed .stink wisps used to be.
STINK_WISP_PHASES = (.7, 3.9)      # rads — the second trails the first by ~π
STINK_WISP_OFFSET = 2             # frames between the two trails' phases

# Per-loop-frame opacity of a trail: starts invisible, fades in fast, stays
# bright through the climb, then dissipates at the crest — the old keyframe's
# curve, baked into the cell's alpha channel instead of animated.
STINK_ALPHA = [.15, .95, .85, .05]


def draw_pile_blob(pen, blob, c):
    """One shaded blob: base fill, soft upper-left sheen, tiny specular glint."""
    cx, cy, rx, ry = blob
    pen.ell(cx, cy, rx, ry, c["base"])
    # Upper-left sheen so the stacked blobs read rounded rather than flat discs
    pen.ell(cx - rx * .30, cy - ry * .45, rx * .55, ry * .45, lighten(c["base"], .14))
    # Specular dot up top-left — same little glint every other sprite has
    pen.ell(cx - rx * .38, cy - ry * .60, max(.7, rx * .10), max(.7, ry * .12), c["specLight"])


def draw_pile(pen, v):
    """One pile variant — ground shadow first, then blobs bottom-to-top."""
    c = POOP_COLORS

    # Grounding shadow on the LCD floor, like every other sprite's
    pen.yoff = 0
    pen.ell(64, 111, 30, 5, (58, 70, 95, 66))

    for blob in [v["bottom"], *([v["middle"]] if v.get("middle") else []),
                 *([v["top"]] if v.get("top") else [])]:
        draw_pile_blob(pen, blob, c)

    if v.get("tail"):              # classic pile: the tilted 💩 tail flick
        pen.tri(v["tail"], lighten(c["base"], .10))
        pen.tri([(p[0] - 1.5, p[1] + 1) for p in v["tail"]], c["light"])

    if v.get("crumbs"):            # the small pile left little specks too
        for cx, cy in v["crumbs"]:
            pen.ell(cx, cy, .9, .9, c["crumb"])


def render_pile_cell(variant_idx):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    draw_pile(Pen(img), PILE_VARIANTS[variant_idx % len(PILE_VARIANTS)])
    return img.resize((CELL, CELL), Image.BOX)


def _wisp_points(bx, by, phase):
    """Sample one wavy trail: x sways about 1.5 sine waves as it climbs, the
    curl widening a little near the crest."""
    pts = []
    n = 46
    for j in range(n + 1):
        u = j / n
        y = by - STINK_WISP_LEN * u                # the trail itself; its rise per frame is pen.yoff
        sway = math.sin(u * 5.4 + phase) * (STINK_SWAY_AMP[0] + \
                                           (STINK_SWAY_AMP[1] - STINK_SWAY_AMP[0]) * u)
        pts.append((bx + sway, y))
    return pts


def _render_wisp_layer(bx, phase, s):
    """Draw one trail on its own layer at loop-frame s — rise via pen.yoff so
    the whole stroke climbs together like the old translateY keyframe did."""
    tmp = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(tmp)
    pen.yoff = -STINK_RISE_PER_FRAME * s
    r_base, r_crest = STINK_STROKE
    pts = _wisp_points(bx, STINK_BASE_Y, phase)
    for j, (x, y) in enumerate(pts):
        r = r_base + (r_crest - r_base) * (j / (len(pts) - 1))
        pen.ell(x, y, r, r, POOP_COLORS["stink"])

    # Baked-in fade: keep just a fraction of the stroke's alpha this frame
    if STINK_ALPHA[s] < 1:
        a = tmp.getchannel('A').point(lambda p: int(p * STINK_ALPHA[s]))
        tmp.putalpha(a)
    return tmp


def render_stink_cell(frame):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    for w, bx in enumerate(STINK_WISP_X):
        s = (frame + w * STINK_WISP_OFFSET) % STINK_FRAMES
        layer = _render_wisp_layer(bx, STINK_WISP_PHASES[w], s)
        img = Image.alpha_composite(img, layer)
    return img.resize((CELL, CELL), Image.BOX)


def make_poop_sheet():
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(POOP_ROWS) * CELL), (0, 0, 0, 0))
    pile_row, stink_row = POOP_ROW_MAP["pile"], POOP_ROW_MAP["stink"]
    for col in range(GRID_COLS):
        cell = render_pile_cell(col)
        sheet.paste(cell, (col * CELL, pile_row * CELL), cell)
        cell = render_stink_cell(col)
        sheet.paste(cell, (col * CELL, stink_row * CELL), cell)
    return sheet


def make_poop_scene_preview():
    """Composite check image: what a mess looks like on screen across the whole
    loop — the pile cell with the stink child parked exactly where style.css puts
    it (same box, bottom-aligned), at POOP_SHEET.cellPx and upscaled for eyeballing.
    Four frames side by side: one per step of the wisp cycle."""
    cell_px = 44            # keep in sync with POOP_SHEET.cellPx
    up = 3                  # preview upscale so the details stay visible

    scene = Image.new("RGBA", (((cell_px + 12) * STINK_FRAMES + 4 * (STINK_FRAMES - 1)) * up,
                               cell_px * up), (192, 201, 164, 255))   # LCD green

    for col in range(STINK_FRAMES):
        frame_img = Image.new("RGBA", (cell_px + 12, cell_px), (0, 0, 0, 0))

        # The pile — one cell shrunk to its on-screen size…
        pile_cell = render_pile_cell(0).resize((cell_px, cell_px), Image.BOX)
        frame_img.paste(pile_cell, (6, 0), pile_cell)

        # …and the stink child parked inset:0 over it — same box, so its art
        # composites exactly where .poop-stink in style.css will show it.
        stink_cell = render_stink_cell(col).resize((cell_px, cell_px), Image.BOX)
        frame_img.paste(stink_cell, (6, 0), stink_cell)

        big = frame_img.resize(((cell_px + 12) * up, cell_px * up), Image.LANCZOS)
        scene.paste(big, (col * ((cell_px + 12) + 4) * up, 0), big)

    return scene


# ===================== thought bubbles (emotion musings) =====================
# The speech bubble that pops over the pet's head while it ponders — which
# emotion it shows is picked by js/thought.js from live stats. Same grid rules
# as everything else, but one four-cell pop sequence per emotion instead of
# pose variations:
#
#     sprites-v2/thoughtBubbles.png  — 512 x 640 px (4 columns x 5 rows)
#
#     row 0: neutral   row 1: happy    row 2: sad
#     row 3: sick      row 4: hungry
#
# Each row plays as emerge → hold → drift & fade → ghost: the bubble squeezes
# out of its tail dots, holds with its emotion icon, then rises and dissolves.
# The fades are baked straight into the alpha channel so js/thought.js only
# steps background-position and drops the element — no CSS draws any of it.

THOUGHT_EMOTIONS = ["neutral", "happy", "sad", "sick", "hungry"]
THOUGHT_FRAME_COUNT = 4     # emerge / hold / drift+fade / ghost

# Shared cloud palette — a soft near-white puff with a cool grey-blue outline
# ring so the bubble stays legible against the LCD's green wash.
THOUGHT_CLOUD = (250, 247, 238)
THOUGHT_EDGE = (176, 193, 207)

# The fluffy cloud is a cluster of overlapping blobs — a big main body plus
# lobes around it. The two trailing dots walk down-left toward the pet's head.
THOUGHT_BLOBS = [
    (76, 50, 30, 26),   # main body
    (51, 63, 17, 15),   # lower-left lobe
    (98, 64, 18, 15),   # lower-right lobe
    (64, 28, 13, 11),   # top bump
    (91, 27, 11, 10),   # upper-right bump
]
THOUGHT_TAIL = [        # (cx, cy, radius) — smallest dot furthest from the cloud
    (46, 95, 3.2),
    (53, 78, 4.6),
]


def draw_thought_dot(pen, cx, cy, r):
    """One mini-puff of the tail — an outlined blob with a lighter cloud face."""
    pen.ell(cx, cy, r + .9, r + .9, THOUGHT_EDGE)          # outline ring first...
    pen.ell(cx, cy, r, r, lighten(THOUGHT_CLOUD, .06))     # ...then the fill on top
    if r > 4:                                              # the bigger puff gets a bump
        pen.ell(cx + r * .75, cy - r * .55, r * .8, r * .8, THOUGHT_EDGE)
        pen.ell(cx + r * .75, cy - r * .55, r * .62, r * .62, lighten(THOUGHT_CLOUD, .1))


def draw_thought_tail(pen):
    for cx, cy, r in THOUGHT_TAIL:
        draw_thought_dot(pen, cx, cy, r)


def draw_thought_cloud(pen):
    # Outline the whole cluster first (slightly larger copies of every blob),
    # then fill — same trick as giving any sprite a dark rim on the LCD.
    for cx, cy, rx, ry in THOUGHT_BLOBS:
        pen.ell(cx, cy, rx + 1.7, ry + 1.7, THOUGHT_EDGE)
    for cx, cy, rx, ry in THOUGHT_BLOBS:
        pen.ell(cx, cy, rx, ry, THOUGHT_CLOUD)
    # A soft sheen across the upper-left lobe keeps the cloud from reading flat
    pen.ell(61, 37, 10, 6.5, lighten(THOUGHT_CLOUD, .18))


def draw_thought_neutral(pen):
    """Dot eyes and a straight mouth — the pet isn't mulling anything in particular."""
    ink = (94, 106, 132)      # calm slate-blue face
    pen.ell(67, 41, 2.7, 3.1, ink)
    pen.ell(85, 41, 2.7, 3.1, ink)
    pen.line(70, 56, 82, 56, ink, w=1.6)


def draw_thought_happy(pen):
    """Caret eyes over a big open smile with rosy cheeks — plus the gold sparkles."""
    eye = (94, 106, 132)
    smile = (197, 100, 122)   # warm rose mouth, same family as the blush
    for cx in (63, 89):       # little ^-eyes, like every happy pet pose
        pen.line(cx - 3.4, 45, cx, 40, eye, w=1.7)
        pen.line(cx, 40, cx + 3.4, 45, eye, w=1.7)

    # Big open smile — pieslice like the pet's own bigSmile, tongue inside
    pen.pieslice((62, 50, 90, 71), 20, 160, smile)
    pen.ell(76, 64, 4.6, 2.7, lighten(smile, .35))

    for cx in (50, 92):       # blush dots on either cheek
        pen.ell(cx, 58, 3.6, 2.9, (233, 141, 152, 120))

    # Gold sparkle crown around the cloud — same gold as every happy pose
    for sx, sy, sr in ((33, 17, 4.1), (116, 15, 3.5), (24, 85, 2.7)):
        pen.star(sx, sy, sr, (255, 219, 92))
        pen.ell(sx, sy, max(.5, sr * .3), max(.5, sr * .3), (255, 255, 255, 240))


def draw_thought_sad(pen):
    """Slate eyes with a downturned mouth and one escaping blue tear."""
    ink = (90, 103, 136)      # cooler than neutral — greyer today
    tear = (116, 163, 230)    # the sleep-bubble z-blue
    pen.ell(67, 41, 2.7, 3.1, ink)
    pen.ell(85, 41, 2.7, 3.1, ink)

    # Frown — the smile arc flipped so its corners hang down...
    pen.arc((69, 48, 83, 61), 200, 320, ink, w=1.7)

    pen.tri([(89, 44.5), (86.7, 49.8), (91.3, 49.8)], tear)   # tear: pointed tip...
    pen.ell(89, 52, 2.5, 3, tear)                             # ...falling drop under the eye


def draw_thought_sick(pen):
    """A little red first-aid cross — the same crimson as the medicine kit."""
    red = (212, 64, 64)
    pen.rrect(73, 29.5, 81, 60.5, 2.6, red)    # vertical arm
    pen.rrect(61, 41, 93, 49, 2.6, red)        # horizontal arm


def draw_thought_hungry(pen):
    """A crossed fork and spoon hovering over an empty plate."""
    steel = (187, 195, 204)      # the shop icons' silverware sheen
    steelD = darken(steel, .16)

    pen.ell(76, 61, 17, 5, (203, 209, 218))        # plate rim...
    pen.ell(76, 60, 14, 4.1, lighten(THOUGHT_CLOUD, .02))   # ...plate face

    for tx in (58.5, 62, 65.5):                    # fork: three short tines
        pen.line(tx, 30, tx, 37.5, steelD, w=.9)
    pen.line(62, 37.5, 78, 54, steel, w=1.9)       # ...handle sweeping down-right

    pen.ell(90, 28, 6, 7.5, steelD)                # spoon: oval bowl head
    pen.ell(88.3, 25.8, 2.4, 2.8, lighten(steel, .15))   # tiny specular glint
    pen.line(87.5, 35, 68, 52, steel, w=1.9)       # ...handle sweeping down-left


THOUGHT_ICONS = {
    "neutral": draw_thought_neutral,
    "happy":   draw_thought_happy,
    "sad":     draw_thought_sad,
    "sick":    draw_thought_sick,
    "hungry":  draw_thought_hungry,
}


def render_thought_cell(emotion, frame):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)

    if frame == 0:                        # emerge — a tiny bud squeezing out of the tail
        draw_thought_tail(pen)
        pen.ell(58, 71, 10, 9, THOUGHT_EDGE)
        pen.ell(58, 71, 8, 7.2, THOUGHT_CLOUD)
    else:
        if frame == 3:                    # ghost — a faint memory drifting higher...
            pen.yoff = -12
        elif frame == 2:                  # first fade step as it starts to rise away
            pen.yoff = -7

        draw_thought_tail(pen)
        draw_thought_cloud(pen)
        THOUGHT_ICONS[emotion](pen)

    # Baked-in dissolves: each fading frame keeps just a fraction of its alpha,
    # so the whole cell eases out instead of vanishing mid-frame
    fade = {2: .5, 3: .18}.get(frame, 1.0)
    if fade < 1:
        a = img.getchannel('A').point(lambda p: int(p * fade))
        img.putalpha(a)

    return img


def make_thought_sheet():
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(THOUGHT_EMOTIONS) * CELL), (0, 0, 0, 0))
    for row, emotion in enumerate(THOUGHT_EMOTIONS):
        for col in range(GRID_COLS):
            cell = render_thought_cell(emotion, col).resize((CELL, CELL), Image.BOX)
            sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


# ===================== shop-item icons =====================
# One icon per entry of SHOP_ITEMS in js/shop.js — drawn into a single
# 4 x 2 grid and read row-major by the store rows. Same draw primitives and
# soft flat-shaded look as the pets, just smaller subjects on a shared shelf.

ITEM_ORDER = [
    "berrySnack", "happyCandy", "energyDrink", "deluxeMeal",   # row 0 of the sheet
    "medicineKit", "toyBall", "comfyBed", "organicFoodJar",    # row 1 of the sheet
]

ITEM_COLORS = dict(
    red=(214, 44, 62), redShine=lighten((214, 44, 62), .6),
    leaf=(106, 173, 82),
    pink=(238, 165, 176), cream=(250, 247, 238),
    wood=(172, 120, 78), knob=lighten((172, 120, 78), .25),
    silver=(190, 198, 208), silverDark=(163, 172, 183),
    bolt=(226, 183, 44), boltShine=lighten((226, 183, 44), .35),
    plate=(250, 247, 242), plateRim=(214, 219, 227), dome=(197, 203, 212),
    domeShine=lighten((197, 203, 212), .25), knobDome=(176, 182, 192),
    kitBox=(240, 243, 247), kitHandle=(224, 228, 234), cross=(212, 64, 64),
    ball=(233, 108, 92), ballLight=lighten((233, 108, 92), .35),
    mattress=(172, 204, 232), pillowRim=(238, 165, 176), zBlue=(176, 208, 240),
    jarGlass=(196, 214, 228), jarCap=(148, 156, 170), jarCapBand=(120, 128, 142),
    stew=(88, 150, 72), stewDark=darken((88, 150, 72), .2), carrot=(236, 148, 60),
    spark=(255, 219, 92)   # gold star sparkles, same colour as the happy poses
)


def item_poly(pen, pts, col):
    """Pen has no generic polygon helper, so item icons get their own."""
    pen.d.polygon([(pen._s(x), pen._s(y + pen.yoff)) for x, y in pts], fill=col)


def draw_item_shadow(pen):
    """Shared grounding shadow — identical footprint under every icon."""
    pen.ell(64, 108, 30, 5, (58, 70, 95, 72))


def draw_star_sparkles(pen, spots):
    """The gold star sparkles used all over this file's happy poses."""
    for sx, sy, sr in spots:
        pen.star(sx, sy, sr, ITEM_COLORS["spark"])
        pen.ell(sx, sy, max(.5, sr * .32), max(.5, sr * .32), (255, 255, 255, 240))


def draw_berries_snack(pen):
    """Berry Snack: a little cluster of glossy berries with green leaves."""
    c = ITEM_COLORS
    for bx, by, r in ((40, 62, 9), (93, 88, 10), (62, 76, 16)):
        pen.ell(bx, by, r, r, c["red"])
        pen.ell(bx - r * .35, by - r * .4, max(1.2, r * .2), max(1.2, r * .2), c["redShine"])

    # Leafy sprigs on the top berries — little two-lobe triangles
    for lx, ly, s in ((40, 52, 1.0), (93, 78, 0.8)):
        item_poly(pen, [(lx - 6 * s, ly + 4 * s), (lx + 5 * s, ly - 6 * s),
                        (lx + 2 * s, ly + 1 * s)], c["leaf"])
    # Bigger two-leaf sprig above the centre berry
    item_poly(pen, [(60, 60), (70, 50), (65, 63)], c["leaf"])
    item_poly(pen, [(64, 62), (76, 55), (70, 70)], darken(c["leaf"], .1))


def draw_candy(pen):
    """Happiness Candy: a swirl lollipop — alternating pink & cream pinwheels."""
    c = ITEM_COLORS
    cx, cy, r = 58, 56, 26
    pen.rrect(cx - 2.4, cy + r - 2, cx + 2.4, cy + r + 24, 1.6, c["wood"])   # stick

    for k in range(8):                       # pinwheel wedges, alternating colours
        pen.pieslice((cx - r, cy - r, cx + r, cy + r), k * 45 - 90, (k + 1) * 45 - 90,
                     c["pink"] if k % 2 == 0 else c["cream"])
    pen.ell(cx, cy, 3.2, 3.2, lighten(c["pink"], .3))   # soft centre where the swirls meet

    draw_star_sparkles(pen, ((96, 34, 3.2), (22, 40, 2.2)))


def draw_energy_can(pen):
    """Energy Drink: a slim silver can with a gold lightning bolt."""
    c = ITEM_COLORS
    pen.rrect(50, 34, 76, 98, 7, c["silver"])                    # body
    pen.ell(63, 35, 13, 3.4, c["silverDark"])                     # brushed rim on top
    pen.rrect(52.5, 46, 55.5, 88, 2, lighten(c["silver"], .22))  # vertical shine stripe

    # Gold bolt in three thick strokes — classic zig-zag, reads even at icon size
    pen.line(68, 46, 56, 66, c["bolt"], w=3.6)
    pen.line(56, 66, 70, 61, c["bolt"], w=3.6)
    pen.line(70, 61, 52, 90, c["bolt"], w=3.6)
    pen.line(68.5, 44.5, 60, 55, lighten(c["bolt"], .35), w=1.2)  # tiny edge glint


def draw_deluxe_meal(pen):
    """Deluxe Meal: a silver cloche lifted off a white plate, sparkled over."""
    c = ITEM_COLORS
    pen.ell(64, 100, 32, 4, c["plateRim"])            # plate base shadow ring
    pen.ell(64, 97, 30, 5.5, c["plate"])              # white plate top

    pen.rrect(50, 80, 78, 92, 3, darken(c["dome"], .1))          # skirt between dome & plate
    pen.pieslice((38, 50, 90, 74), 180, 360, c["dome"])           # dome cap (upper half)
    pen.ell(64, 74, 26, 6, darken(c["dome"], .06))                # closes the flat base edge
    pen.arc((44, 58, 84, 78), 140, 250, c["domeShine"], w=2)      # curved shine on the dome
    pen.ell(64, 53, 4.5, 3.5, c["knobDome"])                      # little handle knob up top

    draw_star_sparkles(pen, ((98, 38, 3.0), (34, 28, 2.4)))


def draw_medicine_kit(pen):
    """Medicine Kit: a white first-aid box with a big red cross."""
    c = ITEM_COLORS
    pen.rrect(56, 42, 72, 52, 5, c["kitHandle"])       # carry handle (body overlaps its base)
    pen.rrect(38, 50, 90, 90, 8, c["kitBox"])          # box body
    pen.line(38, 62, 90, 62, darken(c["kitBox"], .1), w=1)   # lid seam across the box

    pen.rrect(59, 68, 69, 84, 2, c["cross"])           # vertical arm of the cross
    pen.rrect(49, 73, 79, 77, 2, c["cross"])           # horizontal arm


def draw_toy_ball(pen):
    """Toy Ball: a glossy bounce ball with a crescent shade and two sparkles."""
    c = ITEM_COLORS
    pen.ell(64, 70, 27, 25, c["ball"])
    pen.ell(57, 71, 23, 22, darken(c["ball"], .18))     # offset darker half -> curved seam feel
    pen.arc((37, 45, 91, 95), 80, 200, lighten(c["ball"], .35), w=1.6)     # pale rim-light along the shaded lower-left lobe
    pen.ell(52, 57, 6, 4.4, c["ballLight"])             # specular highlight top-left

    draw_star_sparkles(pen, ((98, 40, 3.0), (30, 30, 2.2)))


def draw_comfy_bed(pen):
    """Comfy Bed: a light-blue mattress with a pink-edged pillow and drifting z's."""
    c = ITEM_COLORS
    pen.rrect(28, 64, 100, 90, 7, c["mattress"])          # mattress slab
    pen.rrect(32, 82, 96, 88, 4, darken(c["mattress"], .1))   # seam along the foot edge
    pen.rrect(36, 48, 74, 72, 11, c["pillowRim"])          # pillow with pink trim
    pen.rrect(39.5, 51.5, 70.5, 68.5, 9, (250, 247, 242))  # fluffy white middle

    pen.z_letter(88, 36, 4.0, c["zBlue"])                  # asleep already
    pen.z_letter(98, 46, 3.0, lighten(c["zBlue"], .15))


def draw_food_jar(pen):
    """Organic Food Jar: a glassy jar of green stew with carrot chunks."""
    c = ITEM_COLORS
    pen.rrect(52, 62, 76, 92, 5, c["stew"])                # stew inside the jar
    pen.rrect(63, 68, 73, 76, 2, c["carrot"])              # carrot chunk one
    pen.rrect(54, 79, 61, 85, 2, c["carrot"])              # …and another
    pen.ell(56, 75, 2.6, 2.6, c["stewDark"])               # speck of darker gunk
    pen.ell(70, 86, 2.2, 2.2, c["stewDark"])

    # Glass is implied, not tinted: thin bright edges down the sides plus a
    # sheen bar — the stew shows through at full colour underneath.
    pen.rrect(48.5, 52, 51.5, 90, 2, (255, 255, 255, 130))  # left glass edge
    pen.rrect(76.5, 52, 79.5, 90, 2, (255, 255, 255, 130))  # right glass edge
    pen.rrect(54, 58, 57, 86, 3, (255, 255, 255, 90))       # vertical sheen bar

    pen.rrect(44, 42, 84, 56, 5, c["jarCap"])               # screw cap
    pen.rrect(44, 50, 84, 53, 2, c["jarCapBand"])           # cap band
    item_poly(pen, [(63, 49), (71, 42), (68, 53)], c["leaf"])   # little leaf emblem on the cap


def render_item_cell(item_id):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)

    draw_item_shadow(pen)   # grounding shadow first, then the icon on top
    {
        "berrySnack":      draw_berries_snack,
        "happyCandy":      draw_candy,
        "energyDrink":     draw_energy_can,
        "deluxeMeal":      draw_deluxe_meal,
        "medicineKit":     draw_medicine_kit,
        "toyBall":         draw_toy_ball,
        "comfyBed":        draw_comfy_bed,
        "organicFoodJar":  draw_food_jar,
    }[item_id](pen)

    return img


def make_item_sheet():
    n_rows = (len(ITEM_ORDER) + GRID_COLS - 1) // GRID_COLS
    sheet = Image.new("RGBA", (GRID_COLS * CELL, n_rows * CELL), (0, 0, 0, 0))
    for idx, item_id in enumerate(ITEM_ORDER):
        col = idx % GRID_COLS
        row = idx // GRID_COLS
        cell = render_item_cell(item_id).resize((CELL, CELL), Image.BOX)
        sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


def render_cell(pet, state, pose):
    img = Image.new("RGBA", (CELL * SS, CELL * SS), (0, 0, 0, 0))
    pen = Pen(img)

    dead = state == "dead"
    c = dict(pet["palette"])
    if dead:
        c = {k: grayify2(v) for k, v in c.items() if v is not None}
    c.setdefault("eye", (36, 34, 62))
    c.setdefault("mouth", darken(c.get("body") or (80, 90, 130), .5))

    d = {**pose, "eyes": pose.get("eyes", "dead" if dead else "open")}
    pen.yoff = d.get("bodyY", 0)
    features = pet["features"]

    if features.get("penguin"):
        draw_penguin(pen, c, d)
        if state in ("happy", "eat") and not dead:   # pink blush on the cheek patches
            for bx in (42.5, 85.5):
                pen.ell(bx, 71, 3.4, 2.6, (246, 190, 178, 90))
    else:
        draw_body(pen, c, d)
        draw_features(pen, c, d, features)
        draw_face(pen, c, d)                         # dead branch draws X eyes itself

        if state in ("happy", "eat") and not dead:   # blush cheeks
            big = features.get("cheeks") == "big"
            r = (5.2 if big else 3.4) if state == "happy" else (4.6 if big else 3.1)
            alpha = 130 if state == "happy" else 90
            for cx in (41, 87):
                pen.ell(cx, 73, r, r * .8, (231, 139, 150, alpha))

    if not dead:
        draw_shadow(pen, d)
        draw_pose_extras(pen, d)

    return img


def grayify2(c, t=0.55):
    """Backwards-compat alias for the dead-state grey blend."""
    return grayify(c, t)


# ===================== sheet assembly =====================

def make_sheet(pet):
    sheet = Image.new("RGBA", (GRID_COLS * CELL, len(ROW_ORDER) * CELL), (0, 0, 0, 0))
    for state in ROW_ORDER:
        row = ROW_MAP[state]
        for col, pose in enumerate(POSES.get(state, [{}])[:GRID_COLS]):
            # render at SS, box-filter each cell down to native size for clean AA
            cell = render_cell(pet, state, pose).resize((CELL, CELL), Image.BOX)
            sheet.paste(cell, (col * CELL, row * CELL), cell)
    return sheet


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=None, help="output directory (default: sprites-v2)")
    ap.add_argument("--preview", default=None, help="write contact-sheet previews into DIR")
    ap.add_argument("--only-crew", action="store_true", help="skip the pet sheets, draw just the cleaning crew")
    ap.add_argument("--no-crew", action="store_true", help="skip the cleaning-crew sheet, draw just the pets")
    ap.add_argument("--only-xp", action="store_true", help="skip everything else, draw just the XP-coin FX sheet")
    ap.add_argument("--no-xp", action="store_true", help="skip the XP-coin FX sheet")
    ap.add_argument("--only-items", action="store_true", help="skip everything else, draw just the shop-item icons")
    ap.add_argument("--no-items", action="store_true", help="skip the shop-item icons sheet")
    ap.add_argument("--only-bed", action="store_true", help="skip everything else, draw just the bed sheet")
    ap.add_argument("--no-bed", action="store_true", help="skip the bed sheet")
    ap.add_argument("--only-tramp", action="store_true", help="skip everything else, draw just the trampoline sheet")
    ap.add_argument("--no-tramp", action="store_true", help="skip the trampoline sheet")
    ap.add_argument("--only-thought", action="store_true", help="skip everything else, draw just the thought-bubble sheet")
    ap.add_argument("--no-thought", action="store_true", help="skip the thought-bubble sheet")
    ap.add_argument("--only-poop", action="store_true", help="skip everything else, draw just the poop & stink sheet")
    ap.add_argument("--no-poop", action="store_true", help="skip the poop & stink sheet")
    args = ap.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = args.out or os.path.join(root, "sprites-v2")
    os.makedirs(out_dir, exist_ok=True)

    if not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop:
        for pet in ROSTER:
            sheet = make_sheet(pet)
            path = os.path.join(out_dir, f"{pet['id']}.png")
            sheet.save(path)
            frames = {s: len(POSES.get(s, [{}])) for s in ROW_ORDER}
            print(f"{path}: {sheet.width}x{sheet.height}  frames/row={frames}")

    if not args.no_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop:
        sheet = make_crew_sheet()
        path = os.path.join(out_dir, "cleanCrew.png")
        sheet.save(path)
        frames = {s: len(CREW_POSES.get(s, [{}])) for s in CREW_ROWS}
        print(f"{path}: {sheet.width}x{sheet.height}  frames/row={frames}")

    if args.only_xp or (not args.no_xp and not args.only_crew and not args.only_items and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop):
        sheet = make_xp_sheet()
        path = os.path.join(out_dir, "xpFx.png")
        sheet.save(path)
        frames = {s: len(XP_POSES.get(s, [{}])) for s in XP_ROWS}
        print(f"{path}: {sheet.width}x{sheet.height}  frames/row={frames}")

    if args.only_bed or (not args.no_bed and not args.only_crew and not args.only_items and not args.only_xp and not args.only_tramp and not args.only_thought and not args.only_poop):
        sheet = make_bed_sheet()
        path = os.path.join(out_dir, "bed.png")
        sheet.save(path)
        print(f"{path}: {sheet.width}x{sheet.height}  rest row cells={BED_FRAME_COUNT}")

    if args.only_tramp or (not args.no_tramp and not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_thought and not args.only_poop):
        sheet = make_tramp_sheet()
        path = os.path.join(out_dir, "trampoline.png")
        sheet.save(path)
        print(f"{path}: {sheet.width}x{sheet.height}  bounce cells={TRAMP_FRAME_COUNT}")

    if not args.no_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop:
        sheet = make_item_sheet()
        path = os.path.join(out_dir, "shopItems.png")
        sheet.save(path)
        rows_used = (len(ITEM_ORDER) + GRID_COLS - 1) // GRID_COLS
        print(f"{path}: {sheet.width}x{sheet.height}  icons={ITEM_ORDER}")

    if args.only_thought or (not args.no_thought and not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_poop):
        sheet = make_thought_sheet()
        path = os.path.join(out_dir, "thoughtBubbles.png")
        sheet.save(path)
        print(f"{path}: {sheet.width}x{sheet.height}  rows={THOUGHT_EMOTIONS}  frames/row={THOUGHT_FRAME_COUNT}")

    if args.only_poop or (not args.no_poop and not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought):
        sheet = make_poop_sheet()
        path = os.path.join(out_dir, "poopSheet.png")
        sheet.save(path)
        print(f"{path}: {sheet.width}x{sheet.height}  pile variants={len(PILE_VARIANTS)}  stink frames/row={STINK_FRAMES}")

    if args.preview:
        os.makedirs(args.preview, exist_ok=True)
        font = ImageFont.load_default()

        def contact_strip(rows):
            """Stack (label, cells) pairs into one labelled contact sheet."""
            strips = []
            for label, cells in rows:
                strip = Image.new("RGBA", (len(cells) * CELL + CELL // 2, CELL), (246, 246, 250, 255))
                x = CELL // 4
                for cell in cells:
                    strip.paste(cell, (x, 0), cell)
                    x += CELL
                strips.append((label, strip))
            contact = Image.new("RGBA", (strips[0][1].width, sum(s[1].height for s in strips)), (255, 255, 255, 255))
            draw = ImageDraw.Draw(contact)
            y = 0
            for label, strip in strips:
                contact.paste(strip, (0, y))
                draw.text((6, y + CELL // 2 - 9), label, fill=(110, 110, 130), font=font)
                y += strip.height
            return contact

        if not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop:
            for pet in ROSTER:
                rows = [(state, [render_cell(pet, state, p).resize((CELL, CELL), Image.BOX)
                                  for p in POSES.get(state, [{}])])
                        for state in ROW_ORDER]
                pvp = os.path.join(args.preview, f"preview_{pet['id']}.png")
                contact_strip(rows).save(pvp)
                print(f"preview: {pvp}")

        if not args.no_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop:
            rows = [(state, [render_crew_cell(p).resize((CELL, CELL), Image.BOX)
                             for p in CREW_POSES.get(state, [{}])])
                    for state in CREW_ROWS]
            pvp = os.path.join(args.preview, "preview_cleanCrew.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")

        if args.only_xp or (not args.no_xp and not args.only_crew and not args.only_items and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop):
            rows = [("xp pop", [render_xp_cell(p).resize((CELL, CELL), Image.BOX)
                                for p in XP_POSES["pop"][:GRID_COLS]])]
            pvp = os.path.join(args.preview, "preview_xpFx.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")

        if args.only_bed or (not args.no_bed and not args.only_crew and not args.only_items and not args.only_xp and not args.only_tramp and not args.only_thought and not args.only_poop):
            # One composite per pet: the exact landing spot js/bed-anim.js computes
            for pet in ROSTER:
                pvp = os.path.join(args.preview, f"preview_scene_{pet['id']}.png")
                make_bed_scene_preview(pet, pvp)
                print(f"preview: {pvp}")

        if args.only_tramp or (not args.no_tramp and not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_thought and not args.only_poop):
            # One labelled strip of the four bounce phases, plus one composite per pet:
            # the exact landing spot js/trampoline-anim.js computes
            rows = [("bounce frames", [render_tramp_cell(col).resize((CELL, CELL), Image.BOX)
                                       for col in range(TRAMP_FRAME_COUNT)])]
            pvp = os.path.join(args.preview, "preview_trampoline.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")

            for pet in ROSTER:
                pvp = os.path.join(args.preview, f"preview_scene_{pet['id']}_tramp.png")
                make_tramp_scene_preview(pet, pvp)
                print(f"preview: {pvp}")

        if not args.no_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought and not args.only_poop:
            # One labelled strip per shelf row — icons left-to-right in ITEM_ORDER
            rows = [("shelf row %d" % (row + 1),
                     [render_item_cell(item).resize((CELL, CELL), Image.BOX)
                      for item in ITEM_ORDER[row * GRID_COLS:(row + 1) * GRID_COLS]])
                     for row in range((len(ITEM_ORDER) + GRID_COLS - 1) // GRID_COLS)]
            pvp = os.path.join(args.preview, "preview_shopItems.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")

        if args.only_thought or (not args.no_thought and not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_poop):
            # One labelled strip per emotion — its four pop-sequence frames in order
            rows = [(emotion, [render_thought_cell(emotion, col).resize((CELL, CELL), Image.BOX)
                               for col in range(THOUGHT_FRAME_COUNT)])
                    for emotion in THOUGHT_EMOTIONS]
            pvp = os.path.join(args.preview, "preview_thought.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")

        if args.only_poop or (not args.no_poop and not args.only_crew and not args.only_items and not args.only_xp and not args.only_bed and not args.only_tramp and not args.only_thought):
            # Labelled strips for the sheet's two rows, plus a scene composite showing
            # one mess at display scale across the whole wisp loop (frames 0 → 3)
            rows = [
                ("pile variants", [render_pile_cell(i).resize((CELL, CELL), Image.BOX)
                                   for i in range(len(PILE_VARIANTS))]),
                ("stink loop", [render_stink_cell(col)
                                for col in range(STINK_FRAMES)]),
            ]
            pvp = os.path.join(args.preview, "preview_poop.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")

            scene = make_poop_scene_preview()
            pvp = os.path.join(args.preview, "preview_poop_scene.png")
            scene.save(pvp)
            print(f"preview: {pvp}")


if __name__ == "__main__":
    main()