import { CORNER_GAMMA } from '@/core/editor/grade-corners'

export const VERTEX_SHADER = `#version 300 es
in vec2 aCorner;
uniform vec2 uCanvas;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uRotation;
out vec2 vUv;

void main() {
  vec2 local = aCorner * uSize * 0.5;
  float c = cos(uRotation);
  float s = sin(uRotation);
  vec2 turned = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 place = (uCenter + turned) / uCanvas * 2.0 - 1.0;

  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(place.x, -place.y, 0.0, 1.0);
}
`

/**
 * Same steps in the same order as the export filters in `core/editor/export-look.ts`.
 * Change both together. The mask runs the steps of maskAlpha in `core/editor/clip-mask.ts`.
 */
export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPicture;
uniform highp sampler3D uGradeTable;
uniform float uHasGrade;

/** Shape of the mask as its place in the list of shapes, -1 without one. */
uniform float uMaskShape;
uniform vec2 uMaskPlace;
uniform vec2 uMaskSize;
uniform float uMaskTurn;
uniform float uMaskRound;
uniform float uMaskSoft;
uniform float uMaskInvert;
uniform vec2 uSize;
uniform vec2 uCrop;
uniform float uAlpha;
uniform float uFlash;
uniform float uTime;
uniform vec3 uGain[2];
uniform vec3 uLift[2];
uniform vec3 uGamma[2];
uniform float uSaturation[2];
uniform float uLook;
uniform vec2 uBlur;
uniform float uEdge;
uniform float uHalation;
uniform vec3 uLight;
uniform float uMirror;
uniform float uBars;
uniform float uGlow;
uniform float uGlowMix;
uniform float uSharpen;
uniform float uSplit;
uniform float uVignette;
uniform float uCorners;
uniform float uScan;
uniform float uGrain;
uniform float uBlock;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float GOLDEN = 2.39996323;
const int TAPS = 28;
const float EDGE_ANGLE = 1.25;

vec3 step1(vec3 color, int at) {
  vec3 tone = pow(clamp(color * uGain[at] + uLift[at], 0.0, 1.0), uGamma[at]);
  float luma = dot(tone, LUMA);

  return clamp(mix(vec3(luma), tone, uSaturation[at]), 0.0, 1.0);
}

/** The table of the Grade tool. Its entries sit in the middle of the cells of the texture. */
vec3 graded(vec3 color) {
  if (uHasGrade < 0.5) {
    return color;
  }

  float side = float(textureSize(uGradeTable, 0).x);

  return texture(uGradeTable, clamp(color, 0.0, 1.0) * (side - 1.0) / side + 0.5 / side).rgb;
}

vec3 grade(vec3 color) {
  vec3 base = step1(graded(color), 0);

  return mix(base, step1(base, 1), uLook);
}

vec2 place(vec2 uv) {
  vec2 spot = clamp(uv, 0.0, 1.0);

  if (uMirror > 0.5 && spot.x > 0.5) {
    spot.x = 1.0 - spot.x;
  }

  return (spot - 0.5) * uCrop + 0.5;
}

vec4 pick(vec2 uv, float lod) {
  return textureLod(uPicture, place(uv), lod);
}

vec4 soft(vec2 uv, vec2 sigma) {
  vec2 pixels = sigma * uSize.y;
  float widest = max(pixels.x, pixels.y);

  if (widest < 0.3) {
    return pick(uv, 0.0);
  }

  vec2 texel = 1.0 / uSize;
  // A streak is sharp across, so it can't use smaller copies as much as an even blur.
  // A photo is often much larger than its place on the canvas.
  float shrink = float(textureSize(uPicture, 0).y) * uCrop.y / uSize.y;
  float lod = max(0.0, log2(shrink * mix(widest / 10.0, widest / 2.0, step(widest * 0.5, min(pixels.x, pixels.y)))));
  vec4 sum = pick(uv, lod);
  float total = 1.0;

  for (int i = 1; i < TAPS; i++) {
    float reach = sqrt(float(i) / float(TAPS)) * 2.5;
    float angle = float(i) * GOLDEN;
    float weight = exp(-0.5 * reach * reach);

    sum += pick(uv + vec2(cos(angle), sin(angle)) * reach * pixels * texel, lod) * weight;
    total += weight;
  }

  return sum / total;
}

vec4 picture(vec2 uv) {
  if (uBlock > 0.0) {
    float block = max(2.0, uBlock * uSize.y);
    vec2 cell = vec2(block) / uSize;

    return textureLod(uPicture, place((floor(uv / cell) + 0.5) * cell), log2(block));
  }

  vec4 color = soft(uv, uBlur);

  if (uEdge > 0.0) {
    float reach = length((uv - 0.5) * uSize) / length(uSize * 0.5);
    float middle = pow(cos(EDGE_ANGLE * reach), 4.0);

    color = mix(soft(uv, vec2(uEdge)), color, middle);
  }

  if (uSharpen > 0.0) {
    color.rgb += (color.rgb - soft(uv, vec2(0.0016)).rgb) * uSharpen;
  }

  return color;
}

vec3 look(vec2 uv) {
  vec3 color = grade(picture(uv).rgb);

  if (uGlowMix > 0.0) {
    vec3 light = grade(soft(uv, vec2(uGlow)).rgb);

    color = mix(color, 1.0 - (1.0 - color) * (1.0 - light), uGlowMix);
  }

  if (uHalation > 0.0) {
    vec3 light = grade(soft(uv, vec2(uGlow)).rgb) * vec3(1.0, 0.35, 0.15);

    color = mix(color, 1.0 - (1.0 - color) * (1.0 - light), uHalation);
  }

  return color;
}

float noise(vec2 at) {
  return fract(sin(dot(at, vec2(12.9898, 78.233)) + uTime * 43.7) * 43758.5453);
}

float maskAlpha(vec2 uv) {
  if (uMaskShape < -0.5) {
    return 1.0;
  }

  vec2 ratio = vec2(uSize.x / uSize.y, 1.0);
  vec2 away = (uv - uMaskPlace) * ratio;
  float c = cos(uMaskTurn);
  float s = sin(uMaskTurn);
  vec2 at = vec2(away.x * c + away.y * s, away.y * c - away.x * s);
  vec2 side = uMaskSize * ratio * 0.5;
  float shortest = min(side.x, side.y);
  float edge = abs(at.y) - side.y;

  if (uMaskShape < 0.5) {
    float corner = uMaskRound * shortest;
    vec2 past = abs(at) - side + corner;

    edge = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - corner;
  } else if (uMaskShape < 1.5) {
    edge = (length(at / side) - 1.0) * shortest;
  } else if (uMaskShape < 2.5) {
    edge = at.y;
  }

  float feather = max(uMaskSoft, 0.75 / uSize.y);
  float alpha = 1.0 - smoothstep(-feather, feather, edge);

  return mix(alpha, 1.0 - alpha, uMaskInvert);
}

void main() {
  float alpha = maskAlpha(vUv) * texture(uPicture, place(vUv)).a;
  vec3 color = look(vUv);

  if (uSplit > 0.0) {
    color.r = look(vUv + vec2(uSplit, 0.0)).r;
    color.b = look(vUv - vec2(uSplit, 0.0)).b;
  }

  if (uCorners != 0.0) {
    vec2 away = vUv * 2.0 - 1.0;
    float edge = clamp((dot(away, away) * 0.5 - 0.25) / 0.75, 0.0, 1.0);

    color *= pow(1.0 - uCorners * edge * edge * (3.0 - 2.0 * edge), 1.0 / ${CORNER_GAMMA});
  }

  if (uVignette > 0.0) {
    float reach = length((vUv - 0.5) * uSize) / length(uSize * 0.5);
    float fall = cos(uVignette * reach);

    color *= fall * fall * fall * fall;
  }

  color *= 1.0 - uScan * 0.33 * (0.5 + 0.5 * cos(vUv.y * 180.0 * 6.2831853));
  color += (noise(floor(vUv * uSize)) - 0.5) * uGrain / 255.0;
  color = mix(clamp(color, 0.0, 1.0), uLight, uFlash);
  color *= step(uBars, vUv.y) * step(uBars, 1.0 - vUv.y);
  outColor = vec4(color, alpha * uAlpha);
}
`
