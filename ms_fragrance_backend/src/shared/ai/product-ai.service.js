import { loadMasterProductImage } from './master-product-image.js';
import { createAiFillDiagnostics } from './ai-fill-diagnostics.js';
import AppError from '../../core/errors/AppError.js';

// GPT image model used for reference-based generation. gpt-image-2 supports the
// images.edit reference operation used below.
const IMAGE_MODEL = 'gpt-image-2';

class ProductAiService {
    constructor({ client, loadMasterImage, imageAdapter, textAdapter, env }) {
        this.client = client;
        // Injectable so tests can supply a stub; production uses the real loader.
        this.loadMasterImage = loadMasterImage || loadMasterProductImage;
        // Provider adapter for the reference-image generation call. When none
        // is injected, the built-in OpenAI images.edit path below is used
        // (gpt-image-2), preserving the existing default behaviour. The
        // container injects adapters for alternative providers (e.g. Eden AI
        // via PRODUCT_IMAGE_PROVIDER=edenai, Cloudflare Workers AI via
        // PRODUCT_IMAGE_PROVIDER=cloudflare) from image-provider.js.
        this.imageAdapter = imageAdapter || null;
        // Text provider adapter for AI Fill. When none is injected, the
        // built-in OpenAI responses.create path in generateProductData is
        // used (gpt-5.5), preserving the existing default behaviour.
        this.textAdapter = textAdapter || null;
        // Diagnostics read AI_FILL_DEBUG from this env. Injectable so tests can
        // exercise debug logging without mutating process.env.
        this.env = env || process.env;
    }

    buildProductDataRequest(name) {
        return {
            model: 'gpt-5.5',

            instructions: `
You are an expert perfume and attar ecommerce content assistant.

Generate product information that can be directly reviewed and inserted into an ecommerce product form.

Rules:
- Use the provided product name as the primary source.
- Generate concise, premium, natural ecommerce copy.
- Generate both a short description and a detailed full description.
- Identify fragrance family and fragrance type when reasonably known.
- Separate fragrance notes into top, heart, and base notes.
- Only provide a brand when it can be confidently identified from the product name.
- Only provide a category when reasonably known.
- Never invent prices, discounts, stock, ratings, reviews, or business status.
- Never invent certifications, manufacturer claims, ingredients, or unsupported facts.
- If information is uncertain, return an empty string.
- Do not generate fields that are not requested.
- Return only the structured JSON data.
            `,

            input: `Generate product information for:

${name}`,

            text: {
                format: {
                    type: 'json_schema',
                    name: 'product_data',
                    strict: true,
                    schema: {
                        type: 'object',

                        properties: {
                            name: {
                                type: 'string'
                            },

                            description: {
                                type: 'string'
                            },

                            fullDescription: {
                                type: 'string'
                            },

                            brand: {
                                type: 'string'
                            },

                            category: {
                                type: 'string'
                            },

                            fragranceFamily: {
                                type: 'string'
                            },

                            fragranceType: {
                                type: 'string'
                            },

                            topNotes: {
                                type: 'string'
                            },

                            heartNotes: {
                                type: 'string'
                            },

                            baseNotes: {
                                type: 'string'
                            }
                        },

                        required: [
                            'name',
                            'description',
                            'fullDescription',
                            'brand',
                            'category',
                            'fragranceFamily',
                            'fragranceType',
                            'topNotes',
                            'heartNotes',
                            'baseNotes'
                        ],

                        additionalProperties: false
                    }
                }
            }
        };
    }

    async generateProductData(name, { requestId } = {}) {
        if (!name || !String(name).trim()) {
            throw new AppError(
                'Product name is required to generate product information.',
                400,
                'PRODUCT_NAME_REQUIRED'
            );
        }

        const { model, instructions, text, input } =
            this.buildProductDataRequest(name.trim());
        const schema = text.format.schema;

        // Never log the prompt itself (it contains the operator-supplied product
        // name). Only its length and the input field names are recorded.
        const diagnostics = createAiFillDiagnostics({
            requestId,
            provider: this.textAdapter ? 'cloudflare' : 'openai',
            model: this.textAdapter ? (this.textAdapter.model || 'unknown') : model,
            promptLength: instructions.length + input.length,
            inputFields: ['name'],
            schema,
            env: this.env
        });

        let outputText;

        try {
            if (this.textAdapter) {
                outputText = await this.textAdapter.generateProductJson({
                    instructions,
                    input,
                    schema,
                    diagnostics
                });
            } else {
                const response = await this.client.responses.create({
                    model,
                    instructions,
                    text,
                    input
                });

                // The OpenAI SDK does not expose the HTTP status; a resolved
                // responses.create call is a 200. Status/usage explain cut-off
                // output such as incomplete_details.reason === "max_output_tokens".
                diagnostics.recordProviderResponse({
                    status: 200,
                    finishReason: response?.incomplete_details?.reason || response?.status || null,
                    usage: response?.usage
                        ? {
                            prompt: response.usage.input_tokens,
                            completion: response.usage.output_tokens
                        }
                        : null
                });

                outputText = response.output_text;
            }
        } catch (error) {
            // Provider-level failures (HTTP error, timeout, bad payload) never
            // reach the parser; log them so they are distinguishable from a
            // malformed JSON body. The adapter keeps its own safe error log.
            diagnostics.logFailure({ phase: 'provider-call', error });
            throw error;
        }

        diagnostics.recordRawOutput(outputText);

        if (!outputText || typeof outputText !== 'string') {
            const error = new AppError(
                'The AI provider returned an empty product response.',
                502,
                'AI_EMPTY_PRODUCT_RESPONSE'
            );
            diagnostics.logFailure({ phase: 'empty-response', error });
            throw error;
        }

        try {
            return JSON.parse(outputText);
        } catch (parseError) {
            diagnostics.recordParseAttempt('raw', parseError);

            // Cloudflare models may wrap JSON in markdown code fences or prefix
            // the response with explanatory text. Strip fences and retry parsing
            // only if the cleaned text is valid JSON; otherwise surface a
            // sanitized error without exposing provider internals.
            const cleaned = String(outputText)
                .replace(/^\s*```json\s*\n?/i, '')
                .replace(/^\s*```\s*\n?/i, '')
                .replace(/\n?\s*```\s*$/i, '')
                .trim();
            if (cleaned !== outputText) {
                try {
                    return JSON.parse(cleaned);
                } catch (cleanedError) {
                    diagnostics.recordParseAttempt('fenced', cleanedError);
                    const error = new AppError(
                        'The AI provider returned invalid product JSON.',
                        502,
                        'AI_INVALID_PRODUCT_JSON'
                    );
                    diagnostics.logFailure({ phase: 'json-parse', error });
                    throw error;
                }
            }
            const error = new AppError(
                'The AI provider returned invalid product JSON.',
                502,
                'AI_INVALID_PRODUCT_JSON'
            );
            diagnostics.logFailure({ phase: 'json-parse', error });
            throw error;
        }
    }

    // Build the image-edit prompt. The master bottle reference image is passed
    // to the API separately (see generateProductImage); this prompt tells the
    // model to keep that bottle identical and only vary the product name and a
    // fragrance-inspired background.
    buildProductImagePrompt({
        name,
        description,
        fragranceFamily,
        topNotes,
        heartNotes,
        baseNotes
    }) {
        return `
Use the supplied reference image of the MS Fragrance bottle as the exact bottle
identity for this shot. Reproduce that same bottle; do not redesign it.

PRODUCT
- Product name: ${name}
- Description: ${description}
- Fragrance family: ${fragranceFamily}
- Top notes: ${topNotes}
- Heart notes: ${heartNotes}
- Base notes: ${baseNotes}

BOTTLE IDENTITY — KEEP EXACTLY AS IN THE REFERENCE IMAGE
- Preserve the bottle's silhouette, proportions and front-facing camera angle.
- Preserve the amber-brown glass, the glossy black cap, the neck and the clear glass base.
- Preserve the ivory rectangular label, its thin border and ornamental details.
- Preserve the "MS FRAGRANCE" brand name and the Arabic text "سعد للعطورات" exactly.
- The only text that changes is the product-name area: print "${name}" there.
- Do NOT remove the MS FRAGRANCE brand or the Arabic text.
- Do NOT invent extra label text, logos, certifications, prices or claims.
- Do NOT redesign the bottle to match the background.

BACKGROUND — INSPIRED BY THIS PRODUCT'S SCENT PROFILE
- Create a premium, photorealistic ecommerce background inspired by the product
  name, description, fragrance family and the top, heart and base notes above.
- Use appropriate fragrance-related materials or atmosphere when relevant, such
  as woods, amber, florals, spices, citrus, musk-inspired tones or smoke.
- Make the background specific to this fragrance — do not reuse a generic look.
- Keep background props behind or around the bottle; they must never obscure the label.

COMPOSITION & QUALITY
- ONE product image only. No multiple bottles, collages, split screens or extra text.
- Keep the entire bottle visible and centered with a consistent, professional composition.
- Photorealistic luxury attar/perfume product photography with sophisticated studio lighting.
- No people. No food or ingredients inside the bottle.
`;
    }

    // Reference-based generation: the master bottle image is passed to the
    // images.edit endpoint as an actual image input (not just prompt text), so
    // every product reuses the same bottle. Returns the raw base64 PNG string,
    // matching the existing frontend contract (res.json({ image })).
    async generatePng(prompt, masterImageFile) {
        const result = await this.client.images.edit({
            model: IMAGE_MODEL,
            image: [masterImageFile],
            prompt,
            size: '1024x1024'
        });

        return result.data[0].b64_json;
    }

    async generateProductImage(productData) {
        const { name } = productData || {};

        // Validate required input before doing any work or hitting the API.
        if (!name || !String(name).trim()) {
            throw new AppError('Product name is required to generate an image.', 400, 'PRODUCT_NAME_REQUIRED');
        }

        const prompt = this.buildProductImagePrompt(productData);

        // Load the single master bottle reference, unless the active adapter
        // cannot consume reference images (text-to-image providers). Throws a
        // safe AppError (503) if the asset is missing — never exposes the
        // filesystem path.
        const needsReference = this.imageAdapter?.supportsReferenceImage !== false;
        const { file: masterImageFile, buffer: masterImageBuffer } = needsReference
            ? await this.loadMasterImage()
            : { file: undefined, buffer: undefined };

        if (this.imageAdapter) {
            return await this.imageAdapter.generatePng({ prompt, imageFile: masterImageFile, imageBuffer: masterImageBuffer });
        }

        return await this.generatePng(prompt, masterImageFile);
    }
}

export default ProductAiService;