// The player's adjustable character, drawn to match the cast in characters/.
// Everything is coloured from the settings below, so a new skin tone, hair
// colour, hairstyle or top is one more entry in a list. Same 720 x 720 space as
// the cast's drawings.

export type HairStyle = 'woman' | 'man' | 'nonbinary'

export const SKIN_TONES = [
  { name: 'Light', skin: '#F6E3D5', shade: '#D9B8A4' },
  { name: 'Medium', skin: '#DDB396', shade: '#B98A6C' },
  { name: 'Brown', skin: '#A87A60', shade: '#835A45' },
  { name: 'Deep', skin: '#6B4C42', shade: '#4C342D' },
] as const

export const HAIR_COLORS = [
  { name: 'Black', color: '#231A38' },
  { name: 'Brown', color: '#7A4A35' },
  { name: 'Yellow', color: '#F7FF93' },
  { name: 'Teal', color: '#2AD2D2' },
  { name: 'Pink', color: '#F3829A' },
  { name: 'White', color: '#F4F4F0' },
] as const

export const TOP_COLORS = [
  { name: 'Teal', color: '#37EFEF', shade: '#2AD2D2' },
  { name: 'Yellow', color: '#F7FF93', shade: '#D9DF6A' },
  { name: 'Pink', color: '#F79AAC', shade: '#DB7488' },
  { name: 'Purple', color: '#4A3579', shade: '#35245A' },
  { name: 'White', color: '#FFFFF4', shade: '#D8D8CC' },
] as const

// Hair drawn behind and in front of the head.
const HAIR: Record<HairStyle, { back: string; front: string }> = {
  woman: {
    back: '<path d="M360 112C226 112 146 206 146 344V560C146 604 178 634 220 634H500C542 634 574 604 574 560V344C574 206 494 112 360 112Z"/>',
    front:
      '<path d="M360 128C246 128 172 214 178 392C206 372 222 336 230 300C286 290 334 256 360 208C386 256 434 290 490 300C498 336 514 372 542 392C548 214 474 128 360 128Z"/>',
  },
  man: {
    back: '',
    front:
      '<path d="M182 352C164 214 236 132 350 124C372 92 428 84 462 108C524 128 556 220 538 352H520C518 310 506 272 484 246C424 268 330 268 246 240C218 268 202 308 200 352Z"/>',
  },
  nonbinary: {
    back: '<circle cx="186" cy="330" r="40"/><circle cx="196" cy="392" r="30"/>',
    front:
      '<circle cx="238" cy="232" r="62"/><circle cx="306" cy="170" r="66"/><circle cx="398" cy="158" r="70"/><circle cx="480" cy="212" r="58"/><path d="M236 170H470L520 250C440 262 330 262 206 290Z"/>',
  },
}

function eye(cx: number, r: number) {
  return `<circle cx="${cx}" cy="400" r="${r}" fill="white"/>
<circle cx="${cx}" cy="400" r="${r * 0.74}" fill="#31ECEC"/>
<circle cx="${cx}" cy="400" r="${r * 0.74 - 2}" stroke="black" stroke-opacity="0.1" stroke-width="4"/>
<circle cx="${cx}" cy="400" r="${r * 0.22}" fill="#19102D"/>
<circle cx="${cx + 9}" cy="391" r="5.5" fill="white"/>`
}

// The deep socket and heavy brow line the whole cast has.
function socket(cx: number, shade: string) {
  return `<ellipse cx="${cx}" cy="398" rx="72" ry="112" fill="url(#paint0_player)"/>
<path d="M${cx - 72} 404C${cx - 74} 336 ${cx - 42} 284 ${cx} 284C${cx + 42} 284 ${cx + 74} 336 ${cx + 72} 404C${cx + 68} 342 ${cx + 38} 298 ${cx} 298C${cx - 38} 298 ${cx - 68} 342 ${cx - 72} 404Z" fill="${shade}"/>`
}

export function playerArt(style: HairStyle, skin: string, shade: string, hair: string) {
  const head = 'C530 528 456 634 360 634C264 634 190 528 190 378C190 246 262 180 360 180C458 180 530 246 530 378Z'
  return `<g fill="${hair}">${HAIR[style].back}</g>
<rect x="168" y="372" width="32" height="96" rx="16" transform="rotate(-12 184 420)" fill="${skin}"/>
<rect x="520" y="372" width="32" height="96" rx="16" transform="rotate(12 536 420)" fill="${skin}"/>
<ellipse cx="183" cy="420" rx="5" ry="14" transform="rotate(-12 183 420)" fill="${shade}"/>
<ellipse cx="537" cy="420" rx="5" ry="14" transform="rotate(12 537 420)" fill="${shade}"/>
<path d="M530 378${head}" transform="translate(0 11)" fill="${shade}"/>
<path d="M530 378${head}" fill="${skin}"/>
${socket(282, shade)}
${socket(438, shade)}
<g class="face-eyes">
${eye(286, 50)}
${eye(434, 50)}
</g>
<circle cx="360" cy="503" r="16" fill="#19102D" fill-opacity="0.75"/>
<path d="M357 420H363L376 500H344Z" fill="${skin}"/>
<path d="M357 420H363L376 500H344Z" fill="white" fill-opacity="0.16"/>
<ellipse cx="360" cy="499" rx="16" ry="13" fill="${skin}"/>
<ellipse cx="360" cy="499" rx="16" ry="13" fill="white" fill-opacity="0.16"/>
<g class="face-mouth-closed"><path d="M336 566C336 560 347 564 360 564C373 564 384 560 384 566C384 573 373 577 360 577C347 577 336 573 336 566Z" fill="${shade}"/></g>
<g fill="${hair}">${HAIR[style].front}</g>
<defs>
<linearGradient id="paint0_player" x1="0" y1="286" x2="0" y2="510" gradientUnits="userSpaceOnUse"><stop stop-color="white" stop-opacity="0.22"/><stop offset="1" stop-color="white" stop-opacity="0.04"/></linearGradient>
</defs>`
}
