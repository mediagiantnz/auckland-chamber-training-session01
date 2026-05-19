// Anthropic client wrapper. Loads the API key from Secrets Manager once per
// container, exposes typed generation helpers, applies prompt caching, logs
// token usage and post-processes output through `enforceHouseStyleDeep`.

import Anthropic from '@anthropic-ai/sdk';
import { env } from './env.js';
import { getSecretJson, getSecretString } from './secrets.js';
import { newId } from './ids.js';
import { enforceHouseStyleDeep } from './style.js';
import type {
  Angle,
  BlogContent,
  Platform,
  ScanPage,
  Topic,
} from './types.js';

// ---------------------------------------------------------------------------
// Client construction. Accept either `{ "apiKey": "..." }` or a raw string.

let cachedClient: Anthropic | undefined;

async function getClient(): Promise<Anthropic> {
  if (cachedClient) return cachedClient;
  let key: string | undefined;
  try {
    const parsed = await getSecretJson<{ apiKey?: string }>(env.ANTHROPIC_SECRET_ARN);
    if (parsed && typeof parsed.apiKey === 'string') {
      key = parsed.apiKey;
    }
  } catch {
    // Not JSON, fall back to raw string.
  }
  if (!key) {
    key = await getSecretString(env.ANTHROPIC_SECRET_ARN);
  }
  cachedClient = new Anthropic({ apiKey: key });
  return cachedClient;
}

// ---------------------------------------------------------------------------
// House-style system prompt that prefixes every call.

const HOUSE_STYLE_PROMPT = [
  'You write copy for Automate AI, a New Zealand business.',
  'Use New Zealand English (organisation, colour, optimise, customise, programme, behaviour, centre).',
  'Do not use em dashes. Do not use en dashes as connectors. Use commas, semicolons or full stops instead.',
  'Do not use emoji.',
  'Be direct, useful and grounded. Avoid hype, exclamation marks and marketing cliches.',
  'When asked for JSON, return JSON only, with no Markdown fences, no preamble and no trailing prose.',
].join(' ');

// ---------------------------------------------------------------------------
// Internal: token logging.

interface UsageLog {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

function logUsage(model: string, kind: string, usage: UsageLog): void {
  console.log(JSON.stringify({
    event: 'claude_usage',
    model,
    kind,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cachedTokens: usage.cachedTokens,
  }));
}

// ---------------------------------------------------------------------------
// Internal: JSON parsing with one retry.

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  // Strip an opening ```json or ``` fence and a closing fence if present.
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  const inner = fenced ? fenced[1] : undefined;
  const candidate = inner !== undefined ? inner.trim() : trimmed;
  return JSON.parse(candidate);
}

interface JsonCallArgs {
  model: string;
  kind: string;
  system: string;
  userMessage: string;
  cacheRefs?: string[];
  maxTokens: number;
  /**
   * JSON Schema for the result tool's input. Required so Claude knows the
   * exact field names to fill in. Without it Claude tends to submit {}.
   */
  schema: Record<string, unknown>;
}

interface TextBlockParam {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
}

async function jsonCall<T>(args: JsonCallArgs): Promise<T> {
  const client = await getClient();
  const systemBlocks: TextBlockParam[] = [
    { type: 'text', text: HOUSE_STYLE_PROMPT, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: args.system, cache_control: { type: 'ephemeral' } },
  ];

  const userContent: TextBlockParam[] = [];
  if (args.cacheRefs && args.cacheRefs.length > 0) {
    for (const ref of args.cacheRefs) {
      // Anthropic rejects empty text blocks with cache_control. Skip them.
      if (typeof ref !== 'string' || ref.trim().length === 0) continue;
      userContent.push({
        type: 'text',
        text: ref,
        cache_control: { type: 'ephemeral' },
      });
    }
  }
  const userMsg = (args.userMessage ?? '').trim().length > 0 ? args.userMessage : ' ';
  userContent.push({ type: 'text', text: userMsg });

  // Tool use gives us guaranteed-structured JSON: Claude returns its answer as
  // the input to a single 'result' tool, validated against an input_schema.
  // Far more reliable than asking for JSON in prose and re-parsing.
  const resp = await client.messages.create({
    model: args.model,
    max_tokens: args.maxTokens,
    system: systemBlocks,
    messages: [{ role: 'user', content: userContent }],
    tools: [
      {
        name: 'result',
        description: 'Submit the final JSON result for this request. All fields are required.',
        input_schema: args.schema as never,
      },
    ],
    tool_choice: { type: 'tool', name: 'result' },
  });

  const rawUsage = resp.usage as {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  const usage: UsageLog = {
    inputTokens: rawUsage.input_tokens ?? 0,
    outputTokens: rawUsage.output_tokens ?? 0,
    cachedTokens:
      (rawUsage.cache_creation_input_tokens ?? 0) +
      (rawUsage.cache_read_input_tokens ?? 0),
  };
  logUsage(args.model, args.kind, usage);

  const toolUseBlock = resp.content.find(
    (c): c is Extract<typeof c, { type: 'tool_use' }> => c.type === 'tool_use' && c.name === 'result',
  );
  if (!toolUseBlock) {
    // Fallback: try to parse any text block as JSON for back-compat.
    const textBlock = resp.content.find(
      (c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text',
    );
    if (textBlock) {
      try {
        return enforceHouseStyleDeep(extractJson(textBlock.text) as T);
      } catch {
        // fall through
      }
    }
    throw new Error(`Claude did not return a 'result' tool call for ${args.kind}.`);
  }
  return enforceHouseStyleDeep(toolUseBlock.input as T);
}

// ---------------------------------------------------------------------------
// Public helpers.

export interface GenerateTopicsInput {
  pages: ScanPage[];
  voiceNotes?: string;
}

export async function generateTopics(input: GenerateTopicsInput): Promise<Topic[]> {
  const pagesSummary = input.pages
    .slice(0, 20)
    .map((p, idx) => {
      const text = p.text.slice(0, 1500);
      return `## Page ${idx + 1}: ${p.title ?? p.url}\nURL: ${p.url}\n${text}`;
    })
    .join('\n\n');

  const system = [
    'You suggest 8 to 12 distinct blog topics for a brand based on their website content and voice notes.',
    'Each topic must have a clear angle, a specific audience and 3 to 6 keywords.',
    'Return JSON shaped like: { "topics": [ { "title": string, "angle": string, "audience": string, "keywords": string[] } ] }.',
  ].join(' ');

  const userMessage = [
    input.voiceNotes ? `Voice notes:\n${input.voiceNotes}\n` : '',
    'Site content follows. Use it to ground each topic.',
  ].join('\n');

  type Raw = { topics: Array<Omit<Topic, 'topicId'>> };
  const parsed = await jsonCall<Raw>({
    model: env.HAIKU_MODEL,
    kind: 'topics',
    system,
    userMessage,
    cacheRefs: [pagesSummary],
    maxTokens: 2000,
    schema: {
      type: 'object',
      required: ['topics'],
      properties: {
        topics: {
          type: 'array',
          minItems: 8,
          maxItems: 12,
          items: {
            type: 'object',
            required: ['title', 'angle', 'audience', 'keywords'],
            properties: {
              title: { type: 'string' },
              angle: { type: 'string' },
              audience: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 6 },
            },
          },
        },
      },
    },
  });

  const list = Array.isArray(parsed.topics) ? parsed.topics : [];
  return list.slice(0, 12).map((t) => ({
    topicId: newId(),
    title: String(t.title ?? ''),
    angle: String(t.angle ?? ''),
    audience: String(t.audience ?? ''),
    keywords: Array.isArray(t.keywords) ? t.keywords.map(String) : [],
  }));
}

export interface GenerateBlogInput {
  topic: Topic;
  scanPages: ScanPage[];
  voiceNotes?: string;
  destinationUrl: string;
}

export async function generateBlog(input: GenerateBlogInput): Promise<BlogContent> {
  const context = input.scanPages
    .slice(0, 10)
    .map((p) => `# ${p.title ?? p.url}\nURL: ${p.url}\n${p.text.slice(0, 1200)}`)
    .join('\n\n');

  const system = [
    'You write long-form blog content for the brand using their voice and site context.',
    'Produce a complete piece: title, meta description (150 to 160 chars), markdown body of 800 to 1500 words,',
    'and 2 to 5 suggested internal link suggestions with anchor text and URLs drawn from the site context.',
    'The body must be valid Markdown using ## subheadings, short paragraphs and at least one list.',
    'Return JSON: { "title": string, "metaDescription": string, "bodyMarkdown": string,',
    '  "suggestedInternalLinks": [ { "anchor": string, "url": string } ] }.',
  ].join(' ');

  const userMessage = [
    `Topic: ${input.topic.title}`,
    `Angle: ${input.topic.angle}`,
    `Audience: ${input.topic.audience}`,
    `Keywords: ${input.topic.keywords.join(', ')}`,
    `Destination URL: ${input.destinationUrl}`,
    input.voiceNotes ? `Voice notes:\n${input.voiceNotes}` : '',
    'Site context follows.',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await jsonCall<BlogContent>({
    model: env.OPUS_MODEL,
    kind: 'blog',
    system,
    userMessage,
    cacheRefs: [context],
    maxTokens: 3500,
    schema: {
      type: 'object',
      required: ['title', 'metaDescription', 'bodyMarkdown', 'suggestedInternalLinks'],
      properties: {
        title: { type: 'string' },
        metaDescription: { type: 'string' },
        bodyMarkdown: { type: 'string', description: '800 to 1500 word Markdown body using ## subheadings, short paragraphs and at least one list.' },
        suggestedInternalLinks: {
          type: 'array',
          minItems: 2,
          maxItems: 5,
          items: {
            type: 'object',
            required: ['anchor', 'url'],
            properties: {
              anchor: { type: 'string' },
              url: { type: 'string' },
            },
          },
        },
      },
    },
  });

  return {
    title: String(parsed.title ?? ''),
    metaDescription: String(parsed.metaDescription ?? ''),
    bodyMarkdown: String(parsed.bodyMarkdown ?? ''),
    suggestedInternalLinks: Array.isArray(parsed.suggestedInternalLinks)
      ? parsed.suggestedInternalLinks.map((l) => ({
          anchor: String(l.anchor ?? ''),
          url: String(l.url ?? ''),
        }))
      : [],
  };
}

interface PlatformSpec {
  description: string;
  charRange: [number, number];
  linkBehaviour: 'direct' | 'bio';
}

const PLATFORM_SPECS: Record<Platform, PlatformSpec> = {
  linkedin: {
    description: 'Professional, direct, no hashtags or at-mentions. Include the destination URL.',
    charRange: [1200, 1800],
    linkBehaviour: 'direct',
  },
  facebook: {
    description: 'Conversational, lightly personal. Include the destination URL.',
    charRange: [400, 800],
    linkBehaviour: 'direct',
  },
  instagram: {
    description: 'Caption with 3 to 6 hashtags at the end. Refer the reader to the link in bio.',
    charRange: [150, 400],
    linkBehaviour: 'bio',
  },
  tiktok: {
    description: 'Short caption supporting a 30 second video. Refer the reader to the link in bio.',
    charRange: [80, 200],
    linkBehaviour: 'bio',
  },
};

export interface GenerateSocialInput {
  blog: BlogContent;
  platform: Platform;
  destinationUrl: string;
  bioUrl?: string;
}

export interface GeneratedSocialVariant {
  angle: Angle;
  body: string;
}

export async function generateSocialVariants(input: GenerateSocialInput): Promise<GeneratedSocialVariant[]> {
  const spec = PLATFORM_SPECS[input.platform];
  const link = spec.linkBehaviour === 'direct' ? input.destinationUrl : (input.bioUrl ?? 'link in bio');

  const system = [
    `Write 2 to 3 ${input.platform} post variants for the same blog article.`,
    `Each variant must use a different angle from the set: hook, stat, story.`,
    `Variant character count must fall within ${spec.charRange[0]} to ${spec.charRange[1]} characters.`,
    spec.description,
    `Reference the link as: ${link}.`,
    'Return JSON: { "variants": [ { "angle": "hook" | "stat" | "story", "body": string } ] }.',
  ].join(' ');

  const userMessage = [
    `Blog title: ${input.blog.title}`,
    `Meta description: ${input.blog.metaDescription}`,
    '',
    'Blog body markdown follows.',
  ].join('\n');

  type Raw = { variants: GeneratedSocialVariant[] };
  const parsed = await jsonCall<Raw>({
    model: env.OPUS_MODEL,
    kind: 'social',
    system,
    userMessage,
    cacheRefs: [input.blog.bodyMarkdown],
    maxTokens: 2500,
    schema: {
      type: 'object',
      required: ['variants'],
      properties: {
        variants: {
          type: 'array',
          minItems: 2,
          maxItems: 3,
          items: {
            type: 'object',
            required: ['angle', 'body'],
            properties: {
              angle: { type: 'string', enum: ['hook', 'stat', 'story'] },
              body: {
                type: 'string',
                description: `The post body, ${spec.charRange[0]} to ${spec.charRange[1]} characters. Must reference the link as: ${link}.`,
              },
            },
          },
        },
      },
    },
  });

  const list = Array.isArray(parsed.variants) ? parsed.variants : [];
  const allowed: Angle[] = ['hook', 'stat', 'story'];
  const cleaned = list
    .map((v) => ({
      angle: allowed.includes(v.angle as Angle) ? (v.angle as Angle) : 'hook',
      body: String(v.body ?? ''),
    }))
    .slice(0, 3);
  if (cleaned.length < 2) {
    // Pad to two variants so the contract is satisfied even on a thin response.
    while (cleaned.length < 2) {
      cleaned.push({ angle: allowed[cleaned.length] ?? 'hook', body: '' });
    }
  }
  return cleaned;
}

export interface GeneratedImagePrompt {
  prompt: string;
  placement: 'hero' | 'inline' | 'social';
}

export interface GenerateImagePromptsInput {
  blog: BlogContent;
}

export async function generateImagePrompts(input: GenerateImagePromptsInput): Promise<GeneratedImagePrompt[]> {
  const system = [
    'Generate 3 to 5 image prompts that illustrate the supplied blog article.',
    'Each prompt is a vivid, concrete art direction (subject, framing, light, mood) suitable for a text-to-image model.',
    'Each prompt has a placement: "hero", "inline" or "social".',
    'Return JSON: { "prompts": [ { "prompt": string, "placement": "hero" | "inline" | "social" } ] }.',
  ].join(' ');
  const userMessage = `Blog title: ${input.blog.title}\n\nBlog body markdown follows.`;
  type Raw = { prompts: Array<{ prompt: string; placement: string }> };
  const parsed = await jsonCall<Raw>({
    model: env.HAIKU_MODEL,
    kind: 'image_prompts',
    system,
    userMessage,
    cacheRefs: [input.blog.bodyMarkdown],
    maxTokens: 1000,
    schema: {
      type: 'object',
      required: ['prompts'],
      properties: {
        prompts: {
          type: 'array',
          minItems: 3,
          maxItems: 5,
          items: {
            type: 'object',
            required: ['prompt', 'placement'],
            properties: {
              prompt: { type: 'string' },
              placement: { type: 'string', enum: ['hero', 'inline', 'social'] },
            },
          },
        },
      },
    },
  });
  const allowed: GeneratedImagePrompt['placement'][] = ['hero', 'inline', 'social'];
  const list = Array.isArray(parsed.prompts) ? parsed.prompts : [];
  return list.slice(0, 5).map((p) => ({
    prompt: String(p.prompt ?? ''),
    placement: allowed.includes(p.placement as GeneratedImagePrompt['placement'])
      ? (p.placement as GeneratedImagePrompt['placement'])
      : 'inline',
  }));
}

export interface GeneratedVideoScript {
  caption: string;
  storyboard: { hook: string; beats: string[]; payoff: string };
}

export interface GenerateVideoScriptInput {
  blog: BlogContent;
}

export async function generateVideoScript(input: GenerateVideoScriptInput): Promise<GeneratedVideoScript> {
  const system = [
    'Generate a 30 second short-form video script and caption for the supplied blog article.',
    'The storyboard has three parts: a hook (0 to 3 seconds), three beats (3 to 25 seconds) and a payoff (25 to 30 seconds).',
    'Return JSON: { "caption": string, "storyboard": { "hook": string, "beats": [string, string, string], "payoff": string } }.',
  ].join(' ');
  const userMessage = `Blog title: ${input.blog.title}\n\nBlog body markdown follows.`;
  type Raw = GeneratedVideoScript;
  const parsed = await jsonCall<Raw>({
    model: env.HAIKU_MODEL,
    kind: 'video_script',
    system,
    userMessage,
    cacheRefs: [input.blog.bodyMarkdown],
    maxTokens: 1000,
    schema: {
      type: 'object',
      required: ['caption', 'storyboard'],
      properties: {
        caption: { type: 'string' },
        storyboard: {
          type: 'object',
          required: ['hook', 'beats', 'payoff'],
          properties: {
            hook: { type: 'string' },
            beats: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'string' } },
            payoff: { type: 'string' },
          },
        },
      },
    },
  });
  const beats = Array.isArray(parsed.storyboard?.beats) ? parsed.storyboard.beats.map(String) : [];
  return {
    caption: String(parsed.caption ?? ''),
    storyboard: {
      hook: String(parsed.storyboard?.hook ?? ''),
      beats: beats.slice(0, 5),
      payoff: String(parsed.storyboard?.payoff ?? ''),
    },
  };
}
