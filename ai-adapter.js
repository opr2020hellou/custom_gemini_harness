import { GoogleGenAI } from '@google/genai';
import { withRetry } from './utils/retry.js';

const ai = new GoogleGenAI({ apiKey: process.env.AI_API_KEY })
const MODEL = 'gemini-3.5-flash-lite'

export const aiAdapter = {
    async ask(messages, tools = []) {
        const contents = messages.reduce((acc, msg) => {
            //первое сообщение - строка
            if (typeof msg === 'string') {
                acc.push({ role: 'user', parts: [{ text: msg }] })
                return acc
            }
            //не первое сообщение - объект с ролью - юзер
            if (msg.role === 'user') {
                acc.push({ role: 'user', parts: [{ text: msg.content }] })
                return acc
            }
            //сообщение - ответ тулы для ИИ модели, по ее запросу, роль - тула
            if (msg.role === 'tool') {
                const part = {
                    functionResponse: {
                        name: msg.name,
                        response: { result: msg.content }
                    }
                }
                const prev = acc[acc.length - 1]
                const prevIsToolResponse = prev?.role === 'user' && prev.parts?.[0]?.functionResponse

                if (prevIsToolResponse) {
                    prev.parts.push(part)
                } else {
                    acc.push({ role: 'user', parts: [part] })
                }
                return acc
            }
            //не первый промпт-не сообщение - строка, не другие сообщения пользователя - объекты и не ответы тулов на ответы-запросы тулов с модели ИИ
            //и у объекта сообщения есть свойство массив объектов parts - значит это прилет ответ из ИИ добавляем обьект с ролью модель
            if (msg.parts) {
                acc.push({ role: 'model', parts: msg.parts })
                return acc
            }
            acc.push({ role: 'model', parts: [{ text: msg.content || '' }] })
            return acc
        }, [])

        const today = new Date().toLocaleDateString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        })

        const systemInstruction = [
            `Сегодняшняя дата: ${today}.`,
            'Ты полезный ИИ-ассистент с доступом к локальной рабочей папке (workspace) и поиску в Google.',
            'Правила работы с файлами:',
            '1. Перед созданием нового файла всегда сначала вызови list_files, чтобы проверить существующие файлы.',
            '2. Если файл с актуальными данными за нужную дату уже есть — прочитай его через read_file и не делай лишний поиск в сети, если пользователь не просил обновить данные.',
            '3. Для имён файлов используй понятные названия на латинице с датой в формате YYYY-MM-DD (например, lida_weather_2026-12-08.txt).'
        ].join('\n')

        const config = {
            systemInstruction,
        }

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


        const response = await withRetry(() =>
          ai.models.generateContent({
              model: MODEL,
              contents,
              config,
          })
        )

        const candidateContent = response.candidates?.[0]?.content || { role: 'model', parts: [] }

        const textContent = candidateContent.parts
          ?.filter((part) => part.text)
          .map((part) => part.text)
          .join('') || ''

        const fnCalls = (response.functionCalls || []).map((call, idx) => ({
            call_id: `call_${Date.now()}_${idx}`,
            name: call.name,
            args: call.args || {},
        }))

        return {
            content: textContent,
            toolsCalls: fnCalls,
            originalItems: [candidateContent],
        }
    },

    // async search(query) {
    //     const response = await withRetry(() =>
    //       ai.models.generateContent({
    //           model: MODEL,
    //           contents: query,
    //           config: {
    //               tools: [{ googleSearch: {} }]
    //           }
    //       })
    //     )
    //
    //     return response.text || 'Ничего не найдено'
    // }
}
