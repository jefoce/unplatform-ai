/**
 * Film and lens effects of the Grade tool on the graphics chip. The formulas and numbers are the
 * ones of `server/tools/grade/engine`, which renders the export. Change both together, the
 * browser test `timeline/grade-film` compares them.
 */

/** Row 0 of the result is the top of the picture, like in an uploaded one. */
export const FILM_VERTEX = `#version 300 es
in vec2 aCorner;
out vec2 vUv;

void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`

/** Lens and film gate move the picture, then the color table grades it. */
export const PLACE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPicture;
uniform highp sampler3D uGradeTable;
uniform float uHasGrade;
uniform vec2 uSize;
uniform vec2 uShift;
uniform float uBend;
uniform float uZoom[3];

vec4 pick(int channel) {
  vec2 away = (vUv - 0.5) * uSize;
  float reach = dot(away, away) / dot(uSize * 0.5, uSize * 0.5);
  vec2 spot = away * uZoom[channel] * (1.0 + uBend * reach) + uShift;

  return texture(uPicture, clamp(spot / uSize + 0.5, 0.0, 1.0));
}

void main() {
  vec4 middle = pick(1);
  vec3 color = vec3(pick(0).r, middle.g, pick(2).b);

  if (uHasGrade > 0.5) {
    float side = float(textureSize(uGradeTable, 0).x);

    color = texture(uGradeTable, color * (side - 1.0) / side + 0.5 / side).rgb;
  }

  outColor = vec4(color, middle.a);
}
`

/** Blur, glow, corners, flicker and grain, in the order of the engine. */
export const FILM_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPicture;
uniform highp sampler2D uGrainTile;
uniform vec2 uSize;

/** Blur radii in pixels: soften, edges, halation, bloom. */
uniform vec4 uSigma;
uniform float uSoften;
uniform float uEdgeBlur;
uniform float uHalation;
uniform float uBloom;
uniform float uVignette;
uniform float uFlicker;
uniform float uGrain;
uniform float uGrainColor;
uniform vec2 uGrainOffset;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const vec3 HALATION_TINT = vec3(1.0, 0.22, 0.04);
const float GLOW_CAP = 7.0;
const float GLOW_SIDE = 270.0;
const float GOLDEN = 2.39996323;
const int TAPS = 40;
const int GLOW_TAPS = 72;

vec3 decode(vec3 color) {
  return mix(color / 12.92, pow((color + 0.055) / 1.055, vec3(2.4)), step(0.04045, color));
}

vec3 encode(vec3 light) {
  return mix(light * 12.92, 1.055 * pow(light, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
}

/** Place and weight of one tap of a soft disc around a pixel. */
vec3 tap(int index, int count, float sigma) {
  float reach = sqrt((float(index) + 0.5) / float(count)) * 2.6;
  float angle = float(index) * GOLDEN;

  return vec3(vec2(cos(angle), sin(angle)) * reach * sigma / uSize, exp(-0.5 * reach * reach));
}

vec3 soft(float sigma) {
  float lod = max(0.0, log2(sigma * 0.6));
  vec4 sum = vec4(0.0);

  for (int i = 0; i < TAPS; i++) {
    vec3 at = tap(i, TAPS, sigma);

    sum += vec4(textureLod(uPicture, vUv + at.xy, lod).rgb, 1.0) * at.z;
  }

  return sum.rgb / sum.a;
}

/** Bright parts around a pixel in linear light. The last number is the one of the halation. */
vec4 brightAround(float sigma) {
  // Smaller copies mix a lamp with the dark around it, so they must stay as sharp as the engine's.
  float lod = max(0.0, max(log2(sigma * 0.18), log2(min(uSize.x, uSize.y) / GLOW_SIDE)));
  vec4 sum = vec4(0.0);
  float total = 0.0;

  for (int i = 0; i < GLOW_TAPS; i++) {
    vec3 at = tap(i, GLOW_TAPS, sigma);
    vec3 color = textureLod(uPicture, vUv + at.xy, lod).rgb;
    float most = max(color.r, max(color.g, color.b));
    float edge = clamp(((dot(color, LUMA) + most) * 0.5 - 0.62) / 0.33, 0.0, 1.0);
    vec3 light = decode(color) * edge * edge * (3.0 - 2.0 * edge);

    sum += vec4(light, max(light.r, dot(light, LUMA))) * at.z;
    total += at.z;
  }

  return sum / total;
}

vec3 withGlow(vec3 color) {
  float near = 0.0;
  vec3 wide = vec3(0.0);

  if (uHalation > 0.0) {
    near = brightAround(uSigma.z).a;
  }

  if (uBloom > 0.0) {
    wide = brightAround(uSigma.w).rgb;
  }

  vec3 glow = near / (1.0 + GLOW_CAP * near) * 0.02 * uHalation * HALATION_TINT;
  vec3 screen = wide / (1.0 + GLOW_CAP * wide) * 0.014 * uBloom;
  vec3 lit = min(vec3(1.0), decode(color) + glow);

  return encode(1.0 - (1.0 - lit) * (1.0 - screen));
}

float grainAt(ivec2 pixel, int shift) {
  return texelFetch(uGrainTile, (pixel + ivec2(shift, 0)) & 511, 0).r;
}

void main() {
  vec4 source = textureLod(uPicture, vUv, 0.0);
  vec3 color = source.rgb;
  vec2 away = vUv * 2.0 - 1.0;
  float reach = dot(away, away) * 0.5;

  if (uSoften > 0.0) {
    color = mix(color, soft(uSigma.x), uSoften / 100.0);
  }

  if (uEdgeBlur > 0.0) {
    float far = clamp((reach - 0.12) / 0.6, 0.0, 1.0);
    float amount = min(1.0, uEdgeBlur / 40.0) * far * far * (3.0 - 2.0 * far);

    if (amount > 0.0) {
      color = mix(color, soft(uSigma.y), amount);
    }
  }

  if (uHalation + uBloom > 0.0) {
    color = withGlow(color);
  }

  if (uVignette != 0.0) {
    float edge = clamp((reach - 0.25) / 0.75, 0.0, 1.0);
    float amount = uVignette * (uVignette > 0.0 ? 0.0075 : 0.006);

    color = encode(min(vec3(1.0), decode(color) * (1.0 - amount * edge * edge * (3.0 - 2.0 * edge))));
  }

  color = clamp(color * uFlicker, 0.0, 1.0);

  if (uGrain > 0.0) {
    ivec2 pixel = ivec2(vUv * uSize) + ivec2(uGrainOffset);
    float luma = dot(color, LUMA);
    float gain = 0.0008 * uGrain * (0.35 + 2.6 * luma * (1.0 - luma));
    vec3 own = vec3(grainAt(pixel, 131), grainAt(pixel, 257), grainAt(pixel, 389));

    color += mix(vec3(grainAt(pixel, 0)), own, uGrainColor / 100.0) * gain;
  }

  outColor = vec4(clamp(color, 0.0, 1.0), source.a);
}
`

/** One soft round spot of dust per point: place, radius and light. */
export const DUST_VERTEX = `#version 300 es
in vec4 aSpot;
uniform vec2 uSize;
out float vRadius;
out float vLight;

void main() {
  vRadius = aSpot.z;
  vLight = aSpot.w;
  gl_PointSize = 2.0 * (aSpot.z + 1.0);
  gl_Position = vec4(aSpot.xy / uSize * 2.0 - 1.0, 0.0, 1.0);
}
`

export const DUST_FRAGMENT = `#version 300 es
precision highp float;
in float vRadius;
in float vLight;
out vec4 outColor;
uniform float uCover;

void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0 * (vRadius + 1.0);

  outColor = vec4(vec3(vLight), clamp(vRadius + 0.5 - away, 0.0, 1.0) * uCover);
}
`
