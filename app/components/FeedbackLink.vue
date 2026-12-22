<script setup lang="ts">
// "Feedback" beside the LegalLinks, in their look: opens the Feedback form
// (FeedbackSheet, #547) over the page.
const t = useStrings()
const { open } = useFeedback()
</script>

<template>
  <button
    type="button"
    aria-haspopup="dialog"
    class="inline-flex min-h-11 items-center rounded-chip px-1.5 tablet:px-2 text-small text-text-muted underline-offset-4 transition-colors duration-fade ease-fade hover:text-text hover:underline focus-visible:text-text focus-visible:outline-2 focus-visible:outline-focus"
    @click="open = true"
  >
    {{ t.feedback.title }}
  </button>
</template>
