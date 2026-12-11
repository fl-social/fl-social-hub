export type TemplateKind = "snippet" | "hashtags" | "template";

export const TEMPLATE_KINDS: { id: TemplateKind; label: string; plural: string; hint: string }[] = [
  { id: "snippet", label: "Snippet", plural: "Snippets", hint: "A line you add often: service times, address, giving link" },
  { id: "hashtags", label: "Hashtags", plural: "Hashtag sets", hint: "A set of hashtags for a ministry or series" },
  { id: "template", label: "Caption", plural: "Captions", hint: "A whole caption to start from" },
];

export const isTemplateKind = (v: unknown): v is TemplateKind => TEMPLATE_KINDS.some((k) => k.id === v);

/** What the composer and the Templates page see (no storage fields). */
export type TemplateView = { id: string; name: string; kind: TemplateKind; text: string; groupId?: string; createdBy: string; mine: boolean; canEdit: boolean };
