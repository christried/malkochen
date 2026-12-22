import { ANTHROPIC_PORT } from './anthropic-port'
import { LOOKUP_FIXTURES } from './source-lookup-fixtures'

// Where the browser tests' dev server listens (playwright.config.ts).
export const E2E_ORIGIN = 'http://localhost:3100'

// Auth settings for every test server (API and browser tests), overriding
// whatever .env holds: a fixed Allowlist, the dev sign-in bypass, and dummy
// Google credentials (Google itself is never called in tests).
// The test Allowlist; any other email is refused. Each user belongs to one
// test file of a suite (tests/tooling/test-users.test.ts): a new file adds its
// own at the end.
export const ALLOWLISTED = ['ada@example.com', 'grace@example.com', 'linus@example.com', 'margaret@example.com', 'barbara@example.com', 'katherine@example.com', 'hedy@example.com', 'mary@example.com', 'ida@example.com', 'annie@example.com', 'joan@example.com', 'radia@example.com', 'frances@example.com', 'sophie@example.com', 'evelyn@example.com', 'alan@example.com', 'dorothy@example.com', 'ruth@example.com', 'jean@example.com', 'emmy@example.com', 'lise@example.com', 'hertha@example.com', 'rosalind@example.com', 'chien-shiung@example.com', 'katalin@example.com', 'hypatia@example.com', 'mileva@example.com', 'maria@example.com', 'inge@example.com', 'grete@example.com', 'youyou@example.com', 'maryam@example.com', 'jocelyn@example.com', 'hilde@example.com', 'marie@example.com', 'emilie@example.com', 'rachel@example.com', 'mae@example.com', 'florence@example.com', 'stephanie@example.com', 'gladys@example.com', 'shafi@example.com', 'vera@example.com', 'cecilia@example.com', 'edith@example.com', 'lynn@example.com', 'tu@example.com', 'chien@example.com', 'nettie@example.com', 'gerty@example.com', 'mcclintock@example.com', 'elion@example.com', 'rosa@example.com', 'meitner@example.com', 'noether@example.com', 'curie@example.com', 'franklin@example.com', 'hodgkin@example.com', 'kohn@example.com', 'lovelace@example.com', 'easley@example.com', 'keller@example.com', 'granville@example.com', 'hamilton@example.com', 'johnson@example.com', 'goldberg@example.com', 'wu@example.com', 'conway@example.com', 'perey@example.com', 'blackwell@example.com', 'sammet@example.com', 'kovalevskaya@example.com', 'germain@example.com', 'agnesi@example.com', 'somerville@example.com', 'hopper@example.com', 'bartik@example.com', 'payne@example.com', 'clarke@example.com', 'holberton@example.com', 'spence@example.com', 'snyder@example.com', 'teitelbaum@example.com', 'wexler@example.com', 'sinclair@example.com', 'kwolek@example.com', 'jemison@example.com', 'ride@example.com', 'lamarr@example.com', 'mirzakhani@example.com', 'goeppert@example.com', 'tharp@example.com', 'vaughan@example.com', 'leavitt@example.com', 'yalow@example.com', 'widnall@example.com', 'blodgett@example.com', 'rubin@example.com', 'carson@example.com', 'cannon@example.com', 'bassi@example.com', 'herschel@example.com', 'fossey@example.com', 'mitchell@example.com', 'quimby@example.com', 'earle@example.com', 'pickering@example.com', 'tereshkova@example.com', 'lonsdale@example.com', 'avery@example.com', 'bell@example.com', 'sabin@example.com', 'apgar@example.com', 'maathai@example.com', 'montessori@example.com', 'nightingale@example.com', 'sanger@example.com', 'pankhurst@example.com', 'salk@example.com', 'cori@example.com', 'jenner@example.com', 'lister@example.com', 'fleming@example.com', 'pasteur@example.com', 'harvey@example.com', 'snow@example.com', 'semmelweis@example.com', 'koch@example.com', 'mendel@example.com', 'faraday@example.com', 'hooke@example.com', 'babbage@example.com', 'boole@example.com', 'shannon@example.com', 'church@example.com', 'turing@example.com', 'darwin@example.com', 'newton@example.com', 'kepler@example.com', 'galileo@example.com', 'tesla@example.com', 'bohr@example.com', 'planck@example.com', 'dirac@example.com', 'fermi@example.com', 'pauli@example.com', 'heisenberg@example.com', 'schrodinger@example.com', 'maxwell@example.com', 'euler@example.com', 'gauss@example.com', 'riemann@example.com', 'hilbert@example.com', 'cantor@example.com', 'godel@example.com', 'neumann@example.com', 'ramanujan@example.com', 'fibonacci@example.com', 'pascal@example.com', 'fermat@example.com', 'descartes@example.com', 'leibniz@example.com', 'laplace@example.com', 'lagrange@example.com', 'fourier@example.com', 'poincare@example.com', 'nash@example.com', 'knuth@example.com', 'dijkstra@example.com', 'ritchie@example.com', 'thompson@example.com', 'torvalds@example.com', 'berners-lee@example.com', 'cerf@example.com', 'kahn@example.com', 'liskov@example.com', 'levi-montalcini@example.com', 'hack@example.com', 'cristoforetti@example.com', 'gianotti@example.com', 'pellegrini@example.com', 'tagliavini@example.com', 'cavalieri@example.com', 'ferrari@example.com', 'volta@example.com', 'avogadro@example.com', 'golgi@example.com', 'marconi@example.com', 'natta@example.com', 'segre@example.com', 'rubbia@example.com', 'majorana@example.com', 'fermi-laura@example.com', 'giacconi@example.com', 'cabibbo@example.com', 'volterra@example.com', 'merian@example.com', 'anning@example.com', 'hildegard@example.com', 'sibylla@example.com', 'agnodice@example.com', 'theano@example.com', 'hroswitha@example.com', 'trotula@example.com', 'ptolemy@example.com', 'eratosthenes@example.com', 'archimedes@example.com', 'euclid@example.com', 'hipparchus@example.com', 'lamport@example.com', 'hoare@example.com', 'backus@example.com', 'mccarthy@example.com', 'wirth@example.com', 'kay@example.com', 'iverson@example.com', 'wilkes@example.com', 'perlis@example.com', 'minsky@example.com', 'engelbart@example.com', 'sutherland@example.com', 'hamming@example.com', 'milner@example.com', 'allen@example.com', 'noyce@example.com', 'kilby@example.com', 'moore@example.com', 'grove@example.com', 'escoffier@example.com', 'child@example.com', 'beard@example.com', 'ottolenghi@example.com', 'oliver@example.com', 'hazan@example.com', 'bocuse@example.com', 'pepin@example.com', 'roden@example.com', 'jaffrey@example.com', 'bourdain@example.com', 'hazelhurst@example.com', 'blanchard@example.com', 'ambrose@example.com', 'thibault@example.com', 'marcella@example.com', 'nigella@example.com', 'okonkwo@example.com', 'varga@example.com', 'zhang@example.com', 'ostrom@example.com', 'goodall@example.com', 'bhatia@example.com', 'okafor@example.com', 'lindqvist@example.com', 'moreau@example.com', 'tanaka@example.com', 'sorensen@example.com', 'abara@example.com', 'artusi@example.com', 'slater@example.com', 'acheson@example.com', 'verdier@example.com', 'blanc@example.com', 'verge@example.com'] as const

// The Operator (CONTEXT.md) of every test server: the only one the Admin
// Page (#348) is for. On the Allowlist like everyone else.
export const OPERATOR = 'babbage@example.com'

// A first sign-in's name and Google photo, as Google would send them; later
// sign-ins keep the first. The dev sign-in takes them for the tests, and
// whether Google says the email is verified (yes unless said otherwise).
// Unlike after Google, a new user has a Username already, made from that
// name, so a test starts on a Board: `username` says otherwise, for the
// tests of the two prompts ('none': as Google leaves a new user;
// 'suggested': as the migration left a user from before Usernames).
export interface Profile {
  name?: string
  image?: string
  emailVerified?: boolean
  username?: 'none' | 'suggested'
}

export function testAuthEnv(baseUrl: string): Record<string, string> {
  return {
    BETTER_AUTH_URL: baseUrl,
    BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    // Spaces around entries on purpose: the Allowlist must ignore them.
    ALLOWLIST_EMAILS: ALLOWLISTED.join(' , '),
    AUTH_DEV_BYPASS: '1',
    OPERATOR_EMAIL: OPERATOR,
    // A VAPID key pair for tests only (made with web-push's
    // generateVAPIDKeys), so push notifications are on. No push service
    // ever sees it: the tests' subscriptions point at a fake one.
    VAPID_PUBLIC_KEY: TEST_VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: 'JNU3GrAgBSIppqVi0CPJWJGluyMLazk2eUdxmB4gSEg',
    VAPID_SUBJECT: 'mailto:push@example.com',
    // The Email Digest and email sign-in are on, sending to a stand-in for
    // Resend (resend-service.ts), never Resend itself. In the browser tests
    // it listens only while a spec that reads the emails runs.
    RESEND_API_KEY: TEST_RESEND_API_KEY,
    RESEND_BASE_URL: `http://127.0.0.1:${RESEND_PORT}`,
    // Snackbert (#423) is on, asking a stand-in for its malkochen function
    // (snackbert-service.ts), never Snackbert itself. Where none listens, as
    // in most test files, the account check fails at once and nobody has
    // Snackbert.
    SNACKBERT_URL: `http://127.0.0.1:${SNACKBERT_PORT}`,
    SNACKBERT_SECRET: TEST_SNACKBERT_SECRET,
    // The Recipe Finder (#501) is on, asking a stand-in for Anthropic
    // (anthropic-service.ts), never Anthropic itself. Where none listens, as
    // in most test files, the model does not answer and a search by Caption
    // fails.
    ANTHROPIC_API_KEY: TEST_ANTHROPIC_API_KEY,
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${ANTHROPIC_PORT}`,
    // Feedback (#547) goes to a stand-in for christried-feedback
    // (feedback-service.ts), never to the service itself. Where none listens,
    // as in most test files, it doesn't arrive.
    FEEDBACK_URL: `http://127.0.0.1:${FEEDBACK_PORT}`,
    FEEDBACK_KEY: TEST_FEEDBACK_KEY,
    // The Sources a Dish added offline is looked up with once it arrives
    // (source-lookup-fixtures.ts), never the real ones.
    SOURCE_LOOKUP_FIXTURES: JSON.stringify(LOOKUP_FIXTURES),
  }
}

export const TEST_AUTH_SECRET = 'test-secret-test-secret-test-secret-0123'

export const TEST_FEEDBACK_KEY = 'test-feedback-key-test-feedback-key-0123'

// Where the stand-in for christried-feedback listens.
export const FEEDBACK_PORT = 3194

export const TEST_SNACKBERT_SECRET = 'test-snackbert-secret-0123456789'

// Where the stand-in for Snackbert listens.
export const SNACKBERT_PORT = 3197

export const TEST_ANTHROPIC_API_KEY = 'sk-ant-test-recipe-finder-key-0123456789'

// Where the stand-in for Anthropic listens (anthropic-port.ts).
export { ANTHROPIC_PORT }

export const TEST_RESEND_API_KEY ='re_test_email_digest_key'

// Where the stand-in for Resend listens.
export const RESEND_PORT = 3198

export const TEST_VAPID_PUBLIC_KEY = 'BPCfxKRCZj0q7rdmViuJLFJEjxRwx-HMi02GzIogk8vL_vKRTFN59vN5eienDkg3E4IAPZ4mYZLd2RyyL9CUSks'
