import { EYE, EYE_RADIUS, MAX_LUMPS, MAX_PULLS, MAX_TOUCHES } from '@/core/scene/skin-field'

/**
 * Deforms the head on the graphics card, after muscles and bones. The same math
 * as `warpPoint` in `core/scene/skin-warp.ts`, plus fine folds next to a pull.
 */
export const WARP_FUNCTIONS = /* glsl */ `
  uniform mat4 warpHead;
  uniform mat4 warpHeadBack;
  uniform vec4 warpSize;
  uniform vec4 warpExtra;
  uniform vec4 warpLag;
  uniform ivec3 warpCounts;
  uniform vec4 warpLumps[ ${MAX_LUMPS} ];
  uniform vec4 warpLumpMoves[ ${MAX_LUMPS} ];
  uniform vec3 warpPulls[ ${MAX_PULLS} ];
  uniform vec4 warpPullsBy[ ${MAX_PULLS} ];

  /** Lids left and right, ears left and right. */
  uniform vec4 warpPairs;
  uniform vec4 warpTouches[ ${MAX_TOUCHES} ];

  /** Radians each eyeball is turned: left to the side and up, right to the side and up. */
  uniform vec4 warpLooks;

  const float FOOT = 1.468;
  const float HEIGHT = 0.19;
  const float DEPTH = 0.05;

  #ifdef WARP_SKIN
  vec3 warpTouched( vec3 p ) {
    float total = 0.0;
    vec3 sum = vec3( 0.0 );

    // The skull does not give way.
    float bone = 1.0 - 0.97 * smoothstep( 1.55, 1.6, p.y );

    for ( int i = 0; i < warpCounts.z; i ++ ) {
      vec4 touch = warpTouches[ i ];
      vec3 inward = normalize( vec3( 0.0, 1.53, 0.045 ) - touch.xyz );
      vec3 way = touch.xyz - p;
      float deep = dot( way, inward );
      vec3 aside = way - inward * deep;
      float depth = deep + touch.w - dot( aside, aside ) / ( touch.w * 4.0 );
      float soft = min( ( depth + sqrt( depth * depth + 0.00002 ) ) / 2.0, 0.024 );
      float amount = soft * bone * smoothstep( -0.09, -0.05, deep );

      total += amount;
      sum += inward * amount * amount;
    }

    vec3 moved = p + sum / max( 0.0001, total );

    for ( int i = 0; i < warpCounts.y; i ++ ) {
      vec3 by = warpPullsBy[ i ].xyz;
      float base = warpPullsBy[ i ].w;
      vec3 way = p - warpPulls[ i ];
      float len = length( by );
      float away = length( way );
      vec3 along = by / max( len, 0.0001 );
      float ahead = dot( way / max( away, 0.00001 ), along );
      float reach = mix( base, max( base, len * 1.65 ), smoothstep( 0.3, 1.0, ahead ) );
      float share = 1.0 - smoothstep( 0.005, reach, away );

      if ( warpPulls[ i ].y < 1.54 ) share *= 1.0 - smoothstep( 1.525, 1.553, p.y );

      vec3 side = normalize( cross( along, vec3( 0.0, 0.25, 1.0 ) ) + vec3( 0.0, 0.0001, 0.0 ) );

      // Tight skin folds in lines that run to the hand.
      float fold = cos( dot( way, side ) / ( 0.0028 + away * 0.055 ) );
      float strength = smoothstep( 0.02, 0.07, len ) * smoothstep( 0.01, 0.03, away );

      moved += by * share;
      moved += vec3( 0.0, 0.0, 0.0021 ) * fold * strength * share * ( 1.0 - share ) * 4.0;
    }

    return moved;
  }

  vec3 warpEared( vec3 p ) {
    float side = p.x > 0.0 ? 1.0 : -1.0;
    float weight = p.x > 0.0 ? warpPairs.z : warpPairs.w;
    float inside = smoothstep( 1.505, 1.52, p.y ) * ( 1.0 - smoothstep( 1.574, 1.592, p.y ) ) * ( 1.0 - smoothstep( 0.05, 0.065, p.z ) );
    float share = smoothstep( 0.0705, 0.0805, abs( p.x ) ) * inside * weight;
    float up = p.y - 1.552;

    return p + share * vec3(
      side * ( 0.03 + max( 0.0, up ) * 0.9 + ( abs( p.x ) - 0.071 ) * 1.4 ),
      up * 1.5 + 0.012,
      ( p.z - 0.03 ) * 0.8 - 0.014
    );
  }

  vec3 warpLid( vec3 p, float weight, float side ) {
    if ( weight < 0.01 ) return p;

    for ( int i = 0; i < warpCounts.x; i ++ ) {
      vec4 lump = warpLumps[ i ];

      if ( abs( lump.w - ${EYE_RADIUS} ) > 0.00001 || lump.x * side < 0.0 ) continue;

      vec3 c = lump.xyz + warpLumpMoves[ i ].xyz;
      float ball = 0.0144 * ( 1.0 + warpLumpMoves[ i ].w * 1.13 ) + 0.0006;
      vec2 d = p.xy - c.xy;
      float away = max( 0.00001, length( d ) );
      float open = clamp( weight * 1.6, 0.0, 1.0 ) * smoothstep( -0.6, 0.1, ( p.z - c.z ) / ball );
      float rim = ball * 0.78;
      float ring = min( away, rim * 1.9 );
      float next = away + ( rim + ring * 0.9 / 1.9 - ring ) * open * ( 1.0 - smoothstep( 1.5, 1.9, away / rim ) );
      float hug = c.z + sqrt( max( 0.0, ball * ball * 1.03 - next * next ) );
      float lift = open * ( 1.0 - smoothstep( 0.9, 1.25, next / ball ) ) * max( 0.0, hug - p.z );

      return vec3( c.xy + d / away * next, p.z + lift );
    }

    return p;
  }

  float warpLooseness( vec3 p ) {
    float low = 1.0 - smoothstep( 1.495, 1.56, p.y );
    float front = smoothstep( 0.03, 0.09, p.z );
    float ear = smoothstep( 0.068, 0.082, abs( p.x ) );
    float neck = smoothstep( 1.42, 1.462, p.y + 0.12 * p.z );

    return max( max( low * front * neck, ear * 0.7 ), 0.04 );
  }
  #endif

  #ifdef WARP_SKIN
    #define WARP_LOOKS false
  #else
    #define WARP_LOOKS ( dot( warpLooks, warpLooks ) > 0.0 )

  vec3 warpRolled( vec3 p ) {
    vec3 c = vec3( p.x > 0.0 ? ${EYE[0].toFixed(4)} : - ${EYE[0].toFixed(4)}, ${EYE[1].toFixed(4)}, ${EYE[2].toFixed(4)} );
    vec2 look = p.x > 0.0 ? warpLooks.xy : warpLooks.zw;
    vec3 d = p - c;

    if ( length( d ) > 0.0172 ) return p;

    float up = d.y * cos( look.y ) + d.z * sin( look.y );
    float front = d.z * cos( look.y ) - d.y * sin( look.y );

    return c + vec3( d.x * cos( look.x ) + front * sin( look.x ), up, front * cos( look.x ) - d.x * sin( look.x ) );
  }
  #endif

  float warpSwelling( float share, float grow ) {
    if ( share < 1.0 ) return share * ( 1.5 - 0.5 * share * share );

    float width = max( 0.8, grow * 0.68 );

    return exp( - ( share - 1.0 ) * ( share - 1.0 ) / ( 2.0 * width * width ) );
  }

  vec3 warpGrown( vec3 p ) {
    vec3 moved = p;

    for ( int i = 0; i < warpCounts.x; i ++ ) {
      vec4 lump = warpLumps[ i ];
      vec4 change = warpLumpMoves[ i ];
      vec3 way = p - lump.xyz;
      float away = max( 0.00001, length( way ) );
      float share = away / lump.w;
      float swell = warpSwelling( share, change.w );
      float carry = share < 1.0 ? 1.0 : swell;

      moved += way / away * change.w * lump.w * swell + change.xyz * carry;
    }

    return moved;
  }

  vec3 warpShaped( vec3 p ) {
    float wide = warpSize.x;
    float tall = warpSize.y;
    float cone = warpSize.z;
    float alien = warpSize.w;
    float mask = smoothstep( 1.452, 1.522, p.y + 0.45 * p.z );
    float up = ( p.y - FOOT ) / HEIGHT;
    float across = wide;

    across *= 1.0 + cone * ( 0.42 - 1.18 * smoothstep( 0.12, 1.05, up ) );
    across *= 1.0 + alien * ( 0.42 * smoothstep( 0.35, 0.85, up ) - 0.3 * ( 1.0 - smoothstep( 0.0, 0.5, up ) ) );
    across = max( 0.12, across );

    vec3 q;

    q.x = p.x * ( 1.0 + ( across - 1.0 ) * mask );
    q.z = DEPTH + ( p.z - DEPTH ) * ( 1.0 + ( across - 1.0 ) * mask * 0.75 );
    q.y = p.y + max( 0.0, p.y - FOOT ) * ( tall - 1.0 + cone * 0.32 * clamp( up, 0.0, 1.0 ) ) * mask;

    float middle = FOOT + 0.085 * tall;
    vec2 flatWay = vec2( q.x, q.y - middle );
    float radius = length( flatWay / vec2( wide, tall ) );
    float angle = warpExtra.x * ( 1.0 - smoothstep( 0.0, 0.135, radius ) ) * mask;
    float c = cos( angle );
    float s = sin( angle );

    q.x = flatWay.x * c - flatWay.y * s;
    q.y = middle + flatWay.x * s + flatWay.y * c;
    q.z += abs( s ) * 0.004;

    return q;
  }

  vec3 warpAll( vec3 rest ) {
    vec3 p = rest;
    float flesh = 0.0;

    #ifdef WARP_SKIN
      p = warpEared( warpTouched( p ) );
      flesh = warpLooseness( rest ) * warpExtra.z * 3.2;
    #else
      p = warpRolled( p );
    #endif

    p = warpGrown( p );

    #ifdef WARP_SKIN
      p = warpLid( p, warpPairs.x, 1.0 );
      p = warpLid( p, warpPairs.y, - 1.0 );
    #endif

    p = warpShaped( p );

    float up = max( 0.0, ( p.y - FOOT ) / HEIGHT );
    float late = warpExtra.y * up * up * 0.9 + flesh;

    p += cross( warpLag.xyz * late, p - vec3( 0.0, 1.49, 0.02 ) );
    p.y -= warpLag.w * flesh;

    return p;
  }
`

/** Position only, for shadows and depth. */
export const MOVE = /* glsl */ `
  if ( warpExtra.w > 0.5 || WARP_LOOKS ) {
    vec3 warpRest = ( warpHeadBack * vec4( transformed, 1.0 ) ).xyz;

    transformed = ( warpHead * vec4( warpAll( warpRest ), 1.0 ) ).xyz;
  }
`

/** Moves two neighbours along, so the light follows every new bulge and fold. */
export const MOVE_WITH_NORMAL = /* glsl */ `
  if ( warpExtra.w > 0.5 || WARP_LOOKS ) {
    vec3 warpRest = ( warpHeadBack * vec4( transformed, 1.0 ) ).xyz;
    vec3 warpNormal = normalize( mat3( warpHeadBack ) * objectNormal );
    vec3 warpPick = abs( warpNormal.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
    vec3 warpSide = normalize( cross( warpPick, warpNormal ) );
    vec3 warpUp = cross( warpNormal, warpSide );
    vec3 warpHere = warpAll( warpRest );
    vec3 warpA = warpAll( warpRest + warpSide * 0.0006 ) - warpHere;
    vec3 warpB = warpAll( warpRest + warpUp * 0.0006 ) - warpHere;
    vec3 warpTurned = cross( warpA, warpB );

    if ( dot( warpTurned, warpTurned ) > 1e-20 ) {
      objectNormal = mat3( warpHead ) * normalize( warpTurned );
    }

    transformed = ( warpHead * vec4( warpHere, 1.0 ) ).xyz;
  }
`
