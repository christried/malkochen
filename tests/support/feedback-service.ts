import { createServer, type Server } from 'node:http'
import type { FeedbackBody } from '../../shared/feedback'
import { FEEDBACK_PORT, TEST_FEEDBACK_KEY } from './test-auth-env'

// A stand-in for christried-feedback (#547), for the tests of the Feedback
// form and its route: the test server, API or browser, forwards Feedback here,
// with FEEDBACK_URL pointed at it (test-auth-env.ts). It keeps every request,
// takes it unless told otherwise, and answers as the service's contract says
// (christried/christried-feedback docs/integrating.md). Never the service itself.

export interface FeedbackRequest {
  method: string
  path: string
  authorization: string
  contentType: string
  body: FeedbackBody
}

// Every answer of the contract besides 200, with its body.
export const REFUSALS = {
  400: { error: 'invalid', field: 'replyAddress' },
  401: { error: 'unauthorized' },
  405: { error: 'method-not-allowed' },
  413: { error: 'payload-too-large' },
  415: { error: 'unsupported-media-type' },
  502: { error: 'delivery-failed' },
} as const

export interface FeedbackService {
  url: string
  // Every request, oldest first, whatever it was answered.
  requests: FeedbackRequest[]
  // From now on, every request is answered with this. 'silent': never
  // answered at all; 'cut': the connection is closed. null: taken.
  answer: (next: keyof typeof REFUSALS | 'silent' | 'cut' | null) => void
  forget: () => void
  close: () => Promise<void>
}

export async function startFeedbackService(): Promise<FeedbackService> {
  const requests: FeedbackRequest[] = []
  let answering: keyof typeof REFUSALS | 'silent' | 'cut' | null = null

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const authorization = String(req.headers.authorization ?? '')
      requests.push({
        method: req.method ?? '',
        path: req.url ?? '',
        authorization,
        contentType: String(req.headers['content-type'] ?? ''),
        body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as FeedbackBody,
      })
      if (answering === 'silent') return
      if (answering === 'cut') return void req.socket.destroy()
      const status = answering ?? (authorization === `Bearer ${TEST_FEEDBACK_KEY}` ? 200 : 401)
      res.statusCode = status
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(status === 200 ? { status: 'delivered' } : REFUSALS[status]))
    })
  })
  await new Promise<void>(resolve => server.listen(FEEDBACK_PORT, '127.0.0.1', resolve))

  return {
    url: `http://127.0.0.1:${FEEDBACK_PORT}`,
    requests,
    answer: (next) => {
      answering = next
    },
    forget: () => {
      requests.splice(0)
      answering = null
    },
    close: () => new Promise((resolve) => {
      // A 'silent' request hangs until its client gives up; the server must not wait for it.
      server.close(() => resolve())
      server.closeAllConnections()
    }),
  }
}
