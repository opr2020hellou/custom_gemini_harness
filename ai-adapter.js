import { GoogleGenAI } from '@google/genai'

const ai = new GoogleGenAI({ apiKey: process.env.AI_API_KEY })
const MODEL = 'gemini-3.5-flash-lite'

export const aiAdapter = {
    async ask(messages, tools = []) {
        // Приводим историю сообщений из memoryRepository к формату contents для SDK
        const contents = messages.map((msg) => {
            if (typeof msg === 'string') {
                return { role: 'user', parts: [{ text: msg }] }
            }
            if (msg.role === 'user') {
                return { role: 'user', parts: [{ text: msg.content }] }
            }
            if (msg.role === 'tool') {
                return {
                    role: 'user',
                    parts: [{
                        functionResponse: {
                            name: msg.name,
                            response: { result: msg.content }
                        }
                    }]
                }
            }
            // Сохраненный объект ответа модели из originalItems
            if (msg.parts) {
                return { role: 'model', parts: msg.parts }
            }
            return { role: 'model', parts: [{ text: msg.content || '' }] }
        })

        // Формируем конфиг с инструментами, если они переданы
        const config = {}
        if (tools.length > 0) {
            config.tools = [{
                functionDeclarations: tools.map((t) => {
                    const { additionalProperties, strict, ...cleanParams } = t.parameters || {}
                    return {
                        name: t.name,
                        description: t.description,
                        parameters: cleanParams,
                    }
                })
            }]
        }

        const response = await ai.models.generateContent({
            model: MODEL,
            contents,
            config,
        })

        const candidateContent = response.candidates?.[0]?.content || { role: 'model', parts: [] }
        const fnCalls = (response.functionCalls || []).map((call, idx) => ({
            call_id: `call_${Date.now()}_${idx}`,
            name: call.name,
            args: call.args || {},
        }))

        return {
            content: response.text || '',
            toolsCalls: fnCalls,
            originalItems: [candidateContent],
        }
    },
}
