import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const { imageBase64, mimeType } = await req.json();

    if (!imageBase64) {
      return NextResponse.json({ error: 'No image provided' }, { status: 400 });
    }

    const dataUrl = `data:${mimeType || 'image/jpeg'};base64,${imageBase64}`;

    const prompt = `You are a receipt detection AI. Analyze this photo and find the receipt.
Return ONLY a JSON object with the bounding box of the receipt as percentage values (0-100):
{
  "x": left edge percentage,
  "y": top edge percentage,
  "width": width percentage,
  "height": height percentage,
  "found": true or false
}

Rules:
- x, y is the top-left corner of the receipt
- width and height define the rectangle around the receipt
- If no receipt is clearly visible, return "found": false with x:0, y:0, width:100, height:100
- Add a small margin (1-2%) around the receipt edges
- Return ONLY the JSON, no other text`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: dataUrl, detail: 'low' } },
          ],
        },
      ],
      max_tokens: 150,
    });

    const text = response.choices[0]?.message?.content?.trim() || '';
    console.log('[crop-receipt] GPT-4o response:', text);

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      // Fallback: return full image bounds
      return NextResponse.json({ x: 0, y: 0, width: 100, height: 100, found: false });
    }

    const result = JSON.parse(jsonMatch[0]);
    return NextResponse.json({
      x: Math.max(0, Number(result.x) || 0),
      y: Math.max(0, Number(result.y) || 0),
      width: Math.min(100, Number(result.width) || 100),
      height: Math.min(100, Number(result.height) || 100),
      found: Boolean(result.found),
    });
  } catch (err) {
    console.error('[crop-receipt] Error:', err);
    // On error, return full image (no crop)
    return NextResponse.json({ x: 0, y: 0, width: 100, height: 100, found: false });
  }
}
