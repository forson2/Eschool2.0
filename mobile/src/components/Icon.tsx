import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * The app's line icons (24px grid, round strokes), so every screen has one consistent style.
 * `fromFa` maps the Font Awesome names the old app stores (notifications, Getting started steps) to these.
 */
export type IconName =
  | 'info' | 'alertCircle' | 'home' | 'bell' | 'book' | 'calculator' | 'hands' | 'language' | 'cubes' | 'userPlus' | 'users' | 'target' | 'briefcase'
  | 'family' | 'key' | 'phone' | 'trophy' | 'star' | 'check' | 'flame' | 'megaphone' | 'message' | 'calendar'
  | 'award' | 'chevronRight' | 'chevronLeft' | 'search' | 'sparkle' | 'x' | 'logout' | 'shield' | 'coins' | 'chart'
  | 'video' | 'clock' | 'alert' | 'flag' | 'gift' | 'crown' | 'lock' | 'rocket' | 'bulb' | 'play' | 'xCircle' | 'link' | 'device'
  // subjects (the course icons) and the course screens
  | 'atom' | 'cross' | 'globe' | 'car' | 'cog' | 'dna' | 'flask' | 'laptop' | 'code' | 'leaf' | 'chip' | 'palette'
  | 'sprout' | 'sqrt' | 'wrench' | 'arrowRight' | 'refresh' | 'list' | 'checkCircle' | 'bolt' | 'layers' | 'paperclip'
  // settings
  | 'user' | 'mail' | 'eye' | 'pen' | 'copy' | 'download' | 'trash' | 'sliders' | 'plus'
  // resources
  | 'heart' | 'heartFill' | 'bookmark' | 'bookmarkFill' | 'headphones' | 'image' | 'file' | 'fileText' | 'grid'
  // calls
  // appearance
  | 'sun'
  | 'moon'
  | 'mic' | 'micOff' | 'videoOff' | 'hangup';

const P: Record<IconName, React.ReactNode> = {
  sun: <><Circle cx={12} cy={12} r={4} /><Path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>,
  moon: <Path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  mic: <><Rect x={9} y={3} width={6} height={11} rx={3} /><Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" /></>,
  micOff: <><Path d="M15 10V6a3 3 0 0 0-5.6-1.5M9 9v2a3 3 0 0 0 4.5 2.6" /><Path d="M5.5 11a6.5 6.5 0 0 0 10.6 5M18.5 11a6.5 6.5 0 0 1-.5 2.5M12 17.5V21M8.5 21h7M3 3l18 18" /></>,
  videoOff: <><Path d="M10 6h3a2.5 2.5 0 0 1 2.5 2.5v3M15.5 15.5A2.5 2.5 0 0 1 13 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6" /><Path d="m15.5 10.5 6-3.5v10l-3.5-2M3 3l18 18" /></>,
  hangup: <Path d="M3.3 13.6c4.9-4.4 12.5-4.4 17.4 0 .6.6.6 1.5 0 2.1l-1.6 1.6c-.5.5-1.3.6-1.9.2l-2-1.3a1.5 1.5 0 0 1-.7-1.3v-1.6a12 12 0 0 0-5 0v1.6c0 .5-.3 1-.7 1.3l-2 1.3c-.6.4-1.4.3-1.9-.2l-1.6-1.6a1.5 1.5 0 0 1 0-2.1z" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  user: <><Circle cx={12} cy={8} r={4} /><Path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1" /></>,
  mail: <><Rect x={3} y={5} width={18} height={14} rx={2.5} /><Path d="m3.5 7 8.5 6 8.5-6" /></>,
  heart: <Path d="M12 20s-7.5-4.6-9.2-9.3C1.7 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.5 3.1 4.4 6.2C19.5 15.4 12 20 12 20z" />,
  heartFill: <Path d="M12 20s-7.5-4.6-9.2-9.3C1.7 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.5 3.1 4.4 6.2C19.5 15.4 12 20 12 20z" fill="currentColor" />,
  bookmark: <Path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" />,
  bookmarkFill: <Path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" fill="currentColor" />,
  headphones: <><Path d="M3.5 17v-4.5a8.5 8.5 0 0 1 17 0V17" /><Rect x={3.5} y={14} width={4.5} height={6.5} rx={1.8} /><Rect x={16} y={14} width={4.5} height={6.5} rx={1.8} /></>,
  image: <><Rect x={3} y={4} width={18} height={16} rx={3} /><Circle cx={9} cy={9.5} r={1.8} /><Path d="m3.5 17.5 5-5 4 4 2.5-2.5 5.5 5" /></>,
  file: <><Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><Path d="M14 3v5h5" /></>,
  fileText: <><Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><Path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  grid: <><Rect x={3.5} y={3.5} width={7} height={7} rx={2} /><Rect x={13.5} y={3.5} width={7} height={7} rx={2} /><Rect x={3.5} y={13.5} width={7} height={7} rx={2} /><Rect x={13.5} y={13.5} width={7} height={7} rx={2} /></>,
  eye: <><Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><Circle cx={12} cy={12} r={3} /></>,
  pen: <><Path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16z" /><Path d="m13.5 6.5 4 4" /></>,
  copy: <><Rect x={8} y={8} width={13} height={13} rx={2.5} /><Path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8" /></>,
  download: <><Path d="M12 3v12M7 10l5 5 5-5" /><Path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></>,
  trash: <><Path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13" /><Path d="M10 11v5M14 11v5" /></>,
  sliders: <><Path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><Circle cx={16} cy={6} r={2} /><Circle cx={10} cy={12} r={2} /><Circle cx={18} cy={18} r={2} /></>,
  bell: <><Path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><Path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" /></>,
  book: <><Path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5V19c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z" /><Path d="M12 6v13.5" /></>,
  calculator: <><Rect x={5} y={2.5} width={14} height={19} rx={2.5} /><Path d="M8.5 6.5h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5v3.5M8.5 18h.01M12 18h.01" /></>,
  hands: <><Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /><Path d="M9 11.5l2 2 4-4" /></>,
  language: <><Circle cx={12} cy={12} r={9} /><Path d="M3 12h18M12 3c2.5 2.7 3.7 5.7 3.7 9s-1.2 6.3-3.7 9c-2.5-2.7-3.7-5.7-3.7-9S9.5 5.7 12 3z" /></>,
  cubes: <><Path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7z" /><Path d="M3.5 7 12 11.5 20.5 7M12 11.5v10" /></>,
  userPlus: <><Circle cx={9} cy={8} r={4} /><Path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M19 8v6M16 11h6" /></>,
  users: <><Circle cx={9} cy={8} r={4} /><Path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 4.1a4 4 0 0 1 0 7.8M22 21v-1a6 6 0 0 0-4-5.7" /></>,
  target: <><Circle cx={12} cy={12} r={9} /><Circle cx={12} cy={12} r={5} /><Circle cx={12} cy={12} r={1} /></>,
  briefcase: <><Rect x={3} y={7} width={18} height={13} rx={2.5} /><Path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18" /></>,
  family: <><Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><Circle cx={12} cy={12} r={2.5} /><Path d="M8 21v-1.5a4 4 0 0 1 8 0V21" /></>,
  key: <><Circle cx={8} cy={15} r={4.5} /><Path d="M11.2 11.8 20 3M17 6l2.5 2.5M14.5 8.5 16.5 10.5" /></>,
  phone: <Path d="M5 3h3l2 5-2.5 1.5a11 11 0 0 0 7 7L16 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />,
  trophy: <><Path d="M7 4h10v5a5 5 0 0 1-10 0z" /><Path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3.5M8.5 20.5h7l-1-3h-5z" /></>,
  star: <Path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  check: <Path d="M4.5 12.5 9.5 17.5 19.5 6.5" />,
  flame: <Path d="M12 21.5c-3.9 0-7-2.8-7-6.6 0-4.4 4.1-6.4 4.5-11.4 2.9 1.9 5 4.6 5.1 7.4.9-.8 1.5-2 1.6-3.3 1.8 1.6 2.8 3.9 2.8 6.4 0 4.3-3.1 7.5-7 7.5z" />,
  megaphone: <><Path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z" /><Path d="M17 8.5a5 5 0 0 1 0 7M7 15l1.5 5" /></>,
  message: <Path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" />,
  calendar: <><Rect x={3} y={4.5} width={18} height={16.5} rx={2.5} /><Path d="M3 9.5h18M8 2.5v4M16 2.5v4" /></>,
  award: <><Circle cx={12} cy={9} r={6} /><Path d="M8.5 14 7 21.5l5-2.5 5 2.5-1.5-7.5" /></>,
  chevronRight: <Path d="m9 5 7 7-7 7" />,
  chevronLeft: <Path d="m15 5-7 7 7 7" />,
  search: <><Circle cx={11} cy={11} r={7} /><Path d="m20 20-3.5-3.5" /></>,
  sparkle: <Path d="M12 3c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7z" />,
  x: <Path d="M6 6l12 12M18 6 6 18" />,
  logout: <><Path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><Path d="M10 16l-4-4 4-4M6 12h10" /></>,
  shield: <Path d="M12 3 4.5 6v5.5c0 4.7 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.8 7.5-9.5V6z" />,
  coins: <><Circle cx={9} cy={9} r={6} /><Path d="M15.5 9.4a6 6 0 1 1-6.1 6.1" /></>,
  chart: <Path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  video: <><Rect x={2.5} y={6} width={13} height={12} rx={2.5} /><Path d="m15.5 10.5 6-3.5v10l-6-3.5" /></>,
  clock: <><Circle cx={12} cy={12} r={9} /><Path d="M12 7v5l3 2" /></>,
  alert: <><Path d="M12 3.5 22 20.5H2z" /><Path d="M12 10v4.5M12 17.5h.01" /></>,
  flag: <Path d="M5 21V4M5 4h12l-2 4 2 4H5" />,
  gift: <><Rect x={3} y={8} width={18} height={4} rx={1} /><Path d="M5 12v8.5h14V12M12 8v12.5M12 8S10.5 3.5 8 4.5 9 8 12 8zM12 8s1.5-4.5 4-3.5S15 8 12 8z" /></>,
  crown: <Path d="M3 7.5 7.5 11 12 4l4.5 7L21 7.5 19 18H5z" />,
  lock: <><Rect x={4.5} y={10.5} width={15} height={10.5} rx={2.5} /><Path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  rocket: <><Path d="M12 2.5c3.5 2.2 5.5 6 5.5 10l-2.5 4h-6l-2.5-4c0-4 2-7.8 5.5-10z" /><Circle cx={12} cy={10} r={2} /><Path d="M9 16.5 7 21M15 16.5 17 21M12 17v4" /></>,
  bulb: <><Path d="M9 18h6M10 21h4" /><Path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></>,
  play: <><Circle cx={12} cy={12} r={9} /><Path d="m10 8.5 5.5 3.5-5.5 3.5z" /></>,
  xCircle: <><Circle cx={12} cy={12} r={9} /><Path d="m9 9 6 6M15 9l-6 6" /></>,
  home: <Path d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2h-4v-6.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1V21H5a2 2 0 0 1-2-2z" />,
  info: <><Circle cx={12} cy={12} r={9} /><Path d="M12 11v5.5M12 7.5h.01" /></>,
  alertCircle: <><Circle cx={12} cy={12} r={9} /><Path d="M12 7.5V13M12 16.5h.01" /></>,
  link: <><Path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><Path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></>,
  device: <><Rect x={6} y={2.5} width={12} height={19} rx={2.5} /><Path d="M11 18.5h2" /></>,
  atom: <><Circle cx={12} cy={12} r={1.4} /><Path d="M12 3.5c2.2 0 4 3.8 4 8.5s-1.8 8.5-4 8.5-4-3.8-4-8.5 1.8-8.5 4-8.5z" transform="rotate(60 12 12)" /><Path d="M12 3.5c2.2 0 4 3.8 4 8.5s-1.8 8.5-4 8.5-4-3.8-4-8.5 1.8-8.5 4-8.5z" transform="rotate(-60 12 12)" /><Path d="M12 3.5c2.2 0 4 3.8 4 8.5s-1.8 8.5-4 8.5-4-3.8-4-8.5 1.8-8.5 4-8.5z" /></>,
  cross: <><Rect x={4.5} y={2.5} width={15} height={19} rx={2} /><Path d="M12 6.5v9M9 9.5h6" /></>,
  globe: <><Circle cx={12} cy={12} r={9} /><Path d="M3.5 9h17M3.5 15h17M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9M12 3c-2.6 2.6-3.8 5.6-3.8 9s1.2 6.4 3.8 9" /></>,
  car: <><Path d="M4 16.5V12l2-5h12l2 5v4.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><Path d="M4 12h16M7.5 14.5h.01M16.5 14.5h.01M6 17.5V20M18 17.5V20" /></>,
  cog: <><Circle cx={12} cy={12} r={3} /><Path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" /><Circle cx={12} cy={12} r={6.5} /></>,
  dna: <Path d="M7 3c0 5 10 7 10 12M17 3c0 5-10 7-10 12M7 21c0-2 1-3.5 2.5-4.5M17 21c0-2-1-3.5-2.5-4.5M8.5 7h7M8.5 11h7M9.5 15.5h5" />,
  flask: <><Path d="M9.5 3h5M10.5 3v6L4.8 18.6A1.6 1.6 0 0 0 6.2 21h11.6a1.6 1.6 0 0 0 1.4-2.4L13.5 9V3" /><Path d="M7.5 15h9" /></>,
  laptop: <><Rect x={4.5} y={4.5} width={15} height={10.5} rx={1.5} /><Path d="M2.5 19h19l-1.5-4h-16z" /></>,
  code: <Path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" />,
  leaf: <><Path d="M5 19c0-8.5 5.5-14 15-14.5C20 14 14.5 19.5 6 19.5" /><Path d="M5 19.5 13 11" /></>,
  chip: <><Rect x={6.5} y={6.5} width={11} height={11} rx={1.5} /><Path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21M10 10h4v4h-4z" /></>,
  palette: <><Path d="M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" /><Circle cx={7.5} cy={11} r={1} /><Circle cx={10} cy={7} r={1} /><Circle cx={14.5} cy={7} r={1} /></>,
  sprout: <><Path d="M12 21v-9" /><Path d="M12 12c0-4-2.5-6.5-7-6.5 0 4 2.5 6.5 7 6.5zM12 14c0-3.5 2.3-5.8 6.5-5.8 0 3.5-2.3 5.8-6.5 5.8z" /></>,
  sqrt: <Path d="M3 13h3l3 7 4.5-16H21M14 10l5 6M19 10l-5 6" />,
  wrench: <Path d="M14.5 6.5a4 4 0 0 0 5 5L21 13l-8 8-2.5-2.5 1-1L4 10l1-1 7.5 7.5 1.5-1.5L6.5 7.5 8 6l7.5 7.5" />,
  arrowRight: <Path d="M4.5 12h15M13.5 6l6 6-6 6" />,
  refresh: <><Path d="M20 11a8 8 0 0 0-14.5-4.5L4 8.5" /><Path d="M4 3.5v5h5M4 13a8 8 0 0 0 14.5 4.5l1.5-2" /><Path d="M20 20.5v-5h-5" /></>,
  list: <Path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  checkCircle: <><Circle cx={12} cy={12} r={9} /><Path d="m8 12.5 2.8 2.8L16.5 9.5" /></>,
  bolt: <Path d="M13 2.5 4.5 13.5h7l-1 8 8.5-11h-7z" />,
  paperclip: <Path d="m20.5 11.5-8.3 8.3a5.2 5.2 0 0 1-7.4-7.4l8.6-8.6a3.5 3.5 0 0 1 4.9 4.9l-8.6 8.6a1.7 1.7 0 0 1-2.5-2.5l7.9-7.9" />,
  layers: <><Path d="M12 3 2.5 8 12 13l9.5-5z" /><Path d="m2.5 12.5 9.5 5 9.5-5M2.5 17l9.5 5 9.5-5" /></>,
};

const FA: Record<string, IconName> = {
  'fa-rotate': 'refresh', 'fa-cubes': 'cubes', 'fa-user-plus': 'userPlus', 'fa-user-group': 'users', 'fa-users': 'users', 'fa-bullseye': 'target',
  'fa-briefcase': 'briefcase', 'fa-people-roof': 'family', 'fa-key': 'key', 'fa-phone': 'phone', 'fa-phone-slash': 'phone',
  'fa-trophy': 'trophy', 'fa-star': 'star', 'fa-check': 'check', 'fa-circle-check': 'check', 'fa-fire': 'flame',
  'fa-bullhorn': 'megaphone', 'fa-comment': 'message', 'fa-comments': 'message', 'fa-envelope': 'message',
  'fa-calendar': 'calendar', 'fa-calendar-check': 'calendar', 'fa-medal': 'award', 'fa-award': 'award',
  'fa-shield-halved': 'shield', 'fa-coins': 'coins', 'fa-chart-line': 'chart', 'fa-book': 'book', 'fa-book-open': 'book',
  'fa-graduation-cap': 'book', 'fa-bell': 'bell', 'fa-hand-sparkles': 'sparkle',
  'fa-user-shield': 'shield', 'fa-user-lock': 'lock', 'fa-lock': 'lock', 'fa-user-check': 'users', 'fa-user-slash': 'xCircle',
  'fa-user-graduate': 'book', 'fa-user-gear': 'shield', 'fa-user-ninja': 'star', 'fa-money-bill-wave': 'coins', 'fa-receipt': 'coins',
  'fa-gem': 'award', 'fa-crown': 'crown', 'fa-ranking-star': 'trophy', 'fa-flag': 'flag', 'fa-flag-checkered': 'flag',
  'fa-triangle-exclamation': 'alert', 'fa-ban': 'xCircle', 'fa-circle-xmark': 'xCircle', 'fa-calendar-xmark': 'calendar',
  'fa-calendar-plus': 'calendar', 'fa-calendar-day': 'calendar', 'fa-calendar-week': 'calendar', 'fa-clock': 'clock',
  'fa-hourglass-half': 'clock', 'fa-hourglass-end': 'clock', 'fa-video': 'video', 'fa-video-slash': 'video',
  'fa-tower-broadcast': 'video', 'fa-play': 'play', 'fa-circle-stop': 'xCircle', 'fa-circle-pause': 'clock',
  'fa-reply': 'message', 'fa-paper-plane': 'message', 'fa-headset': 'message', 'fa-check-circle': 'check',
  'fa-clipboard-check': 'check', 'fa-book-open-reader': 'book', 'fa-chalkboard-user': 'users', 'fa-magnifying-glass': 'search',
  'fa-rotate-left': 'clock', 'fa-scale-balanced': 'shield', 'fa-link-slash': 'link', 'fa-paperclip': 'paperclip',
  'fa-rocket': 'rocket', 'fa-lightbulb': 'bulb', 'fa-gift': 'gift', 'fa-seedling': 'sprout', 'fa-fire-flame-curved': 'flame',
  'fa-dragon': 'flame', 'fa-mobile-screen': 'device', 'fa-right-to-bracket': 'device', 'fa-layer-group': 'cubes',
  'fa-folder-open': 'book', 'fa-cloud-arrow-up': 'cubes', 'fa-hand': 'hands', 'fa-moon': 'clock', 'fa-bed': 'clock',
  'fa-circle-half-stroke': 'star', 'fa-circle': 'star',
  // career and subject icons
  'fa-compass-drafting': 'pen', 'fa-futbol': 'trophy', 'fa-hands-holding-circle': 'hands', 'fa-helmet-safety': 'shield',
  'fa-landmark': 'book', 'fa-music': 'sparkle', 'fa-newspaper': 'book', 'fa-paw': 'hands', 'fa-plane-departure': 'rocket',
  'fa-prescription-bottle-medical': 'shield', 'fa-square-root-variable': 'calculator', 'fa-tractor': 'globe',
  'fa-user-doctor': 'user', 'fa-user-nurse': 'user',
  // achievements
  'fa-anchor': 'shield', 'fa-arrow-trend-up': 'chart', 'fa-arrow-up': 'rocket', 'fa-battery-full': 'bolt',
  'fa-bolt': 'bolt', 'fa-bolt-lightning': 'bolt', 'fa-box-archive': 'layers', 'fa-brain': 'bulb', 'fa-building-columns': 'book',
  'fa-calendar-days': 'calendar',
  'fa-chart-column': 'chart', 'fa-chess-king': 'crown', 'fa-chess-rook': 'shield',   'fa-cloud-sun': 'sparkle', 'fa-crosshairs': 'target', 'fa-dumbbell': 'bolt', 'fa-earth-africa': 'globe', 'fa-explosion': 'sparkle',
  'fa-fire-flame-simple': 'flame', 'fa-forward': 'arrowRight', 'fa-gauge-high': 'chart', 'fa-gears': 'cog',
  'fa-heart': 'hands', 'fa-list-check': 'list', 'fa-meteor': 'rocket', 'fa-mountain': 'flag',
  'fa-pen-nib': 'pen', 'fa-person-running': 'bolt', 'fa-repeat': 'refresh', 'fa-road': 'arrowRight', 'fa-scroll': 'book',
  'fa-shield': 'shield', 'fa-star-and-crescent': 'star', 'fa-star-of-life': 'star', 'fa-sun': 'sparkle',
  'fa-wand-magic-sparkles': 'sparkle', 'fa-link': 'link',
  // course icons
  'fa-atom': 'atom', 'fa-bible': 'cross', 'fa-calculator': 'calculator', 'fa-car': 'car', 'fa-cogs': 'cog', 'fa-dna': 'dna',
  'fa-flask': 'flask', 'fa-globe-africa': 'globe', 'fa-hands-helping': 'hands', 'fa-language': 'language', 'fa-laptop': 'laptop',
  'fa-laptop-code': 'code', 'fa-leaf': 'leaf', 'fa-microchip': 'chip', 'fa-palette': 'palette', 'fa-square-root-alt': 'sqrt',
  'fa-tools': 'wrench',
};

export const fromFa = (fa: string | null | undefined): IconName => FA[String(fa ?? '').trim()] ?? 'bell';

export function Icon({ name, size = 22, color = '#0D1730', stroke = 1.8 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  return (
    <Svg width={size} height={size} style={{ flexShrink: 0 }} viewBox="0 0 24 24" fill="none" color={color} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      {P[name]}
    </Svg>
  );
}
