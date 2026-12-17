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
#     row 3: idle   row 4: play   row 5: sleep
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
# Usage:
#     python tools/gen_sheets.py                 # writes sprites-v2/ (pets + crew)
#     python tools/gen_sheets.py --only-crew     # just the cleaning-crew sheet
#     python tools/gen_sheets.py --no-crew       # just the pets
#     python tools/gen_sheets.py --preview DIR   # contact sheets for eyeballing
# ===================================================================

import argparse
import math
import os

from PIL import Image, ImageDraw, ImageFont

SS = 4        # supersampling factor; drawing happens at 512px per cell
CELL = 128    # native cell size in the final sheet
GRID_COLS = 4

ROW_ORDER = ["dead", "eat", "happy", "idle", "play", "sleep"]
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
    args = ap.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = args.out or os.path.join(root, "sprites-v2")
    os.makedirs(out_dir, exist_ok=True)

    if not args.only_crew:
        for pet in ROSTER:
            sheet = make_sheet(pet)
            path = os.path.join(out_dir, f"{pet['id']}.png")
            sheet.save(path)
            frames = {s: len(POSES.get(s, [{}])) for s in ROW_ORDER}
            print(f"{path}: {sheet.width}x{sheet.height}  frames/row={frames}")

    if not args.no_crew:
        sheet = make_crew_sheet()
        path = os.path.join(out_dir, "cleanCrew.png")
        sheet.save(path)
        frames = {s: len(CREW_POSES.get(s, [{}])) for s in CREW_ROWS}
        print(f"{path}: {sheet.width}x{sheet.height}  frames/row={frames}")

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

        if not args.only_crew:
            for pet in ROSTER:
                rows = [(state, [render_cell(pet, state, p).resize((CELL, CELL), Image.BOX)
                                  for p in POSES.get(state, [{}])])
                        for state in ROW_ORDER]
                pvp = os.path.join(args.preview, f"preview_{pet['id']}.png")
                contact_strip(rows).save(pvp)
                print(f"preview: {pvp}")

        if not args.no_crew:
            rows = [(state, [render_crew_cell(p).resize((CELL, CELL), Image.BOX)
                             for p in CREW_POSES.get(state, [{}])])
                    for state in CREW_ROWS]
            pvp = os.path.join(args.preview, "preview_cleanCrew.png")
            contact_strip(rows).save(pvp)
            print(f"preview: {pvp}")


if __name__ == "__main__":
    main()