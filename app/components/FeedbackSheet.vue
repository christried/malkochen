<script setup lang="ts">
import { FEEDBACK_KINDS, feedbackBody, type FeedbackLimited, type FeedbackRefusal } from '~~/shared/feedback'

// The Feedback form (CONTEXT.md, #547; christried/christried-feedback
// docs/integrating.md), for everyone, signed in or not: the kind, the text
// and, for a Message only, a Reply Address, which is optional and never filled
// in for the person. A refusal shows at its field, with the caret there. Sent,
// Topfbert says thank you; not arrived, everything typed stays to try again.
// Without a key (locally, say) it all shows, with "Abschicken" off and why.
// The rules are shared/feedback.ts's, sending is useFeedbackSending's.
const t = useStrings()
const { open, draft, forget } = useFeedback()
const { canSend, prepare, send } = useFeedbackSending()
const { answering } = useConnection()

const refused = ref<FeedbackRefusal | null>(null)
const limited = ref<FeedbackLimited | null>(null)
const failed = ref(false)
const sending = ref(false)
const arrived = ref(false)
// The honeypot: a person never sees it, so only a bot fills it in.
const website = ref('')
// The form is only in the page once it was asked for.
const asked = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  asked.value = true
  refused.value = null
  limited.value = null
  failed.value = false
  arrived.value = false
  prepare()
})

// A refusal goes as soon as what it was about changes.
watch(() => draft.value.text, () => {
  if (refused.value?.field === 'text') refused.value = null
})
watch(() => [draft.value.replyAddress, draft.value.kind], () => {
  if (refused.value?.field === 'replyAddress') refused.value = null
})

const textId = useId()
const textHintId = useId()
const addressId = useId()
const addressHintId = useId()
const textField = useTemplateRef<HTMLTextAreaElement>('textField')
const addressField = useTemplateRef<HTMLInputElement>('addressField')
const doneButton = useTemplateRef<HTMLButtonElement>('doneButton')

const isMessage = computed(() => draft.value.kind === 'message')
const problemAt = (field: FeedbackRefusal['field']) => refused.value?.field === field && refused.value.problem !== 'kind' ? t.feedback.problems[refused.value.problem] : null
const textProblem = computed(() => problemAt('text'))
const addressProblem = computed(() => problemAt('replyAddress'))
const problemLine = computed(() => {
  if (limited.value) return t.feedback.limited[limited.value.limit](Math.ceil(limited.value.retryAfter / 60))
  return failed.value ? t.feedback.notArrived : ''
})

async function refuse(refusal: FeedbackRefusal) {
  // A bug in the form, not something to fix in a field.
  if (refusal.field === 'kind') {
    failed.value = true
    return
  }
  refused.value = refusal
  await nextTick()
  ;(refusal.field === 'text' ? textField : addressField).value?.focus()
}

async function submit() {
  if (sending.value || canSend.value === false || !answering.value) return
  limited.value = null
  failed.value = false
  const form = { ...draft.value, website: website.value || undefined }
  const checked = feedbackBody(form)
  if ('refused' in checked) return refuse(checked.refused)

  sending.value = true
  const result = await send(form)
  sending.value = false
  if ('refused' in result) return refuse(result.refused)
  if ('limited' in result) {
    limited.value = result.limited
    return
  }
  if (!result.arrived) {
    failed.value = true
    return
  }
  // Closed meanwhile, it stays closed.
  const wasOpen = open.value
  forget()
  open.value = wasOpen
  arrived.value = true
  await nextTick()
  if (wasOpen) doneButton.value?.focus()
}
</script>

<template>
  <AppSheet
    v-model:open="open"
    :title="t.feedback.title"
    :close-label="t.feedback.close"
  >
    <!-- Arrived: Topfbert says thank you. -->
    <div
      v-if="asked && arrived"
      class="flex flex-col items-center gap-3 pb-2 pt-4 text-center"
    >
      <TopfbertIdle
        mood="happy"
        class="thanks w-[140px]"
      />
      <div
        role="status"
        class="flex flex-col gap-1"
      >
        <p class="font-display text-title-m">
          {{ t.feedback.thanks }}
        </p>
        <p class="text-small text-text-muted">
          {{ t.feedback.thanksSub }}
        </p>
      </div>
      <button
        ref="doneButton"
        type="button"
        class="mt-2 w-full rounded-pill bg-inverse px-5 py-3.5 text-button text-on-inverse transition-transform duration-tap ease-tap active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        @click="open = false"
      >
        {{ t.feedback.done }}
      </button>
    </div>

    <form
      v-else-if="asked"
      class="mt-3 flex flex-col gap-4"
      novalidate
      @submit.prevent="submit"
    >
      <p class="text-body text-text-muted">
        {{ t.feedback.intro }}
      </p>

      <fieldset
        class="kinds relative grid grid-cols-3 rounded-pill bg-surface-muted p-1"
        :style="{ '--chosen': FEEDBACK_KINDS.indexOf(draft.kind) }"
      >
        <legend class="sr-only">
          {{ t.feedback.kind }}
        </legend>
        <span
          aria-hidden="true"
          class="thumb absolute inset-y-1 left-1 rounded-pill bg-inverse"
        />
        <label
          v-for="kind in FEEDBACK_KINDS"
          :key="kind"
          class="relative cursor-pointer rounded-[var(--radius-pill)] px-2 py-2.5 text-center text-button transition-colors duration-fade ease-fade has-focus-visible:outline-2 has-focus-visible:outline-focus"
          :class="draft.kind === kind ? 'text-on-inverse' : 'text-text hover:bg-line'"
        >
          <input
            v-model="draft.kind"
            type="radio"
            name="feedback-kind"
            :value="kind"
            class="sr-only"
          >{{ t.feedback.kinds[kind] }}
        </label>
      </fieldset>

      <div>
        <AppField
          :label="t.feedback.text[draft.kind]"
          :control-id="textId"
        >
          <textarea
            :id="textId"
            ref="textField"
            v-model="draft.text"
            rows="5"
            :placeholder="t.feedback.placeholder[draft.kind]"
            :aria-invalid="textProblem ? true : undefined"
            :aria-describedby="textHintId"
          />
        </AppField>
        <p
          :id="textHintId"
          class="field-helper text-danger empty:hidden"
          role="alert"
        >{{ textProblem ?? '' }}</p>
      </div>

      <div v-if="isMessage">
        <AppField
          :label="t.feedback.replyAddress"
          :control-id="addressId"
        >
          <input
            :id="addressId"
            ref="addressField"
            v-model="draft.replyAddress"
            type="email"
            inputmode="email"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :aria-invalid="addressProblem ? true : undefined"
            :aria-describedby="addressHintId"
          >
        </AppField>
        <p
          :id="addressHintId"
          class="field-helper"
          :class="{ 'text-danger': addressProblem }"
          :role="addressProblem ? 'alert' : undefined"
        >
          {{ addressProblem ?? t.feedback.replyHint }}
        </p>
      </div>
      <p
        v-else
        class="px-4 text-caption text-text-muted"
      >
        {{ t.feedback.noAnswer }}
      </p>

      <!-- The honeypot: out of sight, out of the tab order and hidden from
           screen readers. -->
      <div
        aria-hidden="true"
        class="pointer-events-none absolute size-px overflow-hidden opacity-0"
      >
        <label>Website <input
          v-model="website"
          type="text"
          name="website"
          tabindex="-1"
          autocomplete="off"
        ></label>
      </div>

      <p class="px-4 text-caption text-text-muted">
        {{ t.feedback.anonymous }}
        <!-- In a new tab, as the LegalLinks: what was typed stays. -->
        <a
          href="/datenschutz"
          target="_blank"
          rel="noopener noreferrer"
          class="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-focus"
        >{{ t.feedback.privacyLink }}</a>
      </p>

      <p
        role="alert"
        class="px-4 text-small text-danger empty:hidden"
      >{{ problemLine }}</p>
      <p
        v-if="canSend === false || !answering"
        role="status"
        class="px-4 text-small text-text-muted"
      >
        {{ answering ? t.feedback.off : t.offline.needsNet }}
      </p>
      <button
        type="submit"
        class="rounded-pill bg-inverse px-5 py-3.5 text-button text-on-inverse transition-transform duration-tap ease-tap enabled:active:scale-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        :disabled="canSend === false || !answering"
        :aria-disabled="sending || undefined"
      >
        <BusyLabel
          :label="failed ? t.feedback.retry : t.feedback.send"
          :busy-label="t.feedback.sending"
          :busy="sending"
        />
      </button>
    </form>
  </AppSheet>
</template>

<style scoped>
/* The kinds as the handoff's segmented Input, like "Darstellung"
   (ThemePicker): the ink thumb slides behind the chosen one. */
.thumb {
  width: calc((100% - .5rem) / 3);
  translate: calc(var(--chosen) * 100%) 0;
  transition: translate 420ms var(--ease-pop);
}
/* Topfbert pops in with the thank you. Reduced motion: he just fades in. */
.thanks {
  animation: thanks-pop var(--dur-pop) var(--ease-pop) backwards;
}
@keyframes thanks-pop {
  from { scale: .5; opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .thumb {
    transition: none;
  }
  .thanks {
    animation: thanks-fade var(--dur-fade) var(--ease-fade) backwards;
  }
}
@keyframes thanks-fade {
  from { opacity: 0; }
}
</style>
