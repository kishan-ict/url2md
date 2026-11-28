/** Evidence types produced by deterministic in-browser extraction. */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MetaEvidence {
  title: string;
  description: string;
  canonical: string;
  lang: string;
  viewportMeta: string;
  favicon: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  twitterCard: string;
  robotsMeta: string;
  h1: string[];
  h2: string[];
  h3: string[];
  headingCount: number;
  wordCount: number;
  jsonLdTypes: string[];
  licenseHrefs: string[];
  themeColor: string;
}

export interface SectionCounts {
  links: number;
  images: number;
  buttons: number;
  forms: number;
  headings: number;
}

export interface SectionNode {
  tag: string;
  role: string;
  depth: number;
  heading: string;
  headingLevel: number;
  classes: string;
  id: string;
  textSample: string;
  rect: Rect;
  childSections: SectionNode[];
  counts: SectionCounts;
  backgroundColor: string;
  backgroundImage: string;
  signature: string;
  htmlSample: string;
}

export interface ColorUsage {
  value: string;
  count: number;
  background: number;
  text: number;
  border: number;
}

export interface FontUsage {
  family: string;
  count: number;
  weights: number[];
  sizes: number[];
}

export interface ValueCount {
  value: string;
  count: number;
}

export interface ButtonStyle {
  tag: string;
  textSample: string;
  backgroundColor: string;
  color: string;
  borderRadius: string;
  padding: string;
  border: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  boxShadow: string;
  transition: string;
  signature: string;
  count?: number;
}

export interface CardStyle {
  tag: string;
  backgroundColor: string;
  border: string;
  borderRadius: string;
  boxShadow: string;
  padding: string;
  signature: string;
  count?: number;
}

export interface StyleEvidence {
  colors: ColorUsage[];
  fonts: FontUsage[];
  fontSizes: ValueCount[];
  fontWeights: ValueCount[];
  lineHeights: ValueCount[];
  letterSpacings: ValueCount[];
  paddings: ValueCount[];
  margins: ValueCount[];
  gaps: ValueCount[];
  radii: ValueCount[];
  borders: ValueCount[];
  shadows: ValueCount[];
  containers: ValueCount[];
  gradients: ValueCount[];
  buttonStyles: ButtonStyle[];
  cardStyles: CardStyle[];
  cssVariables: ValueCount[];
}

export type AssetKind =
  | "image"
  | "logo"
  | "background"
  | "svg"
  | "video"
  | "favicon"
  | "font"
  | "icon"
  | "og";

export interface AssetEvidence {
  url: string;
  kind: AssetKind;
  alt: string;
  width: number;
  height: number;
  displayedWidth: number;
  displayedHeight: number;
  loading: string;
  section: string;
  inline: boolean;
  sample: string;
  poster: string;
}

export interface LinkEvidence {
  href: string;
  text: string;
  rel: string;
  target: string;
  isNavigation: boolean;
  ariaLabel: string;
}

export interface InteractionEvidence {
  type: string;
  selector: string;
  label: string;
  description: string;
  evidence: Record<string, string | number | boolean>;
  confidence: "observed" | "inferred";
}

export interface FormEvidence {
  action: string;
  method: string;
  selector: string;
  fields: { type: string; name: string; placeholder: string; required: boolean }[];
  fieldCount: number;
}

export interface NavEvidence {
  present: boolean;
  linkCount: number;
  position: string;
  sticky: boolean;
  hasToggle: boolean;
  toggleLabel: string;
  links: { text: string; href: string }[];
}

export interface VisibilityEntry {
  path: string;
  tag: string;
  visible: boolean;
  display: string;
  width: number;
  height: number;
  text: string;
}

export interface ResponsiveEvidence {
  viewport: { width: number; height: number };
  scrollWidth: number;
  scrollHeight: number;
  hasHorizontalOverflow: boolean;
  visibility: VisibilityEntry[];
  gridColumns: ValueCount[];
  fontSizeRange: { min: number; max: number };
  headingSizes: { min: number; max: number } | null;
  nav: NavEvidence;
}

export interface CapturedApiEndpoint {
  method: string;
  url: string;
  host: string;
  pathname: string;
  status: number;
  contentType: string;
  authHint: string | null;
  responseKeys: string[];
}

export interface PageEvidence {
  url: string;
  finalUrl: string;
  viewport: { width: number; height: number; name: "desktop" | "mobile" };
  meta: MetaEvidence;
  outline: SectionNode[];
  styles: StyleEvidence;
  assets: AssetEvidence[];
  links: LinkEvidence[];
  interactions: InteractionEvidence[];
  forms: FormEvidence[];
  nav: NavEvidence;
  responsive: ResponsiveEvidence;
  apiEndpoints?: CapturedApiEndpoint[];
  metrics: {
    elementCount: number;
    imageCount: number;
    linkCount: number;
    parseMs: number;
  };
}

export interface ResponsiveDiff {
  hiddenOnMobile: { tag: string; path: string; text: string }[];
  hiddenOnDesktop: { tag: string; path: string; text: string }[];
  navChanged: boolean;
  desktopNavLinks: number;
  mobileNavLinks: number;
  headingSizeDesktop: { min: number; max: number };
  headingSizeMobile: { min: number; max: number };
  gridColumnsDesktop: ValueCount[];
  gridColumnsMobile: ValueCount[];
  overflowDesktop: boolean;
  overflowMobile: boolean;
  notes: string[];
}

export interface ButtonTokenEvidence {
  backgroundColor: string;
  color: string;
  borderRadius: string;
  padding: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  border: string;
  boxShadow: string;
  textSample: string;
}
