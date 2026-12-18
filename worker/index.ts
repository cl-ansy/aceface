const NOT_FOUND = 404;

export default {
  fetch() {
    return new Response(null, { status: NOT_FOUND });
  },
} satisfies ExportedHandler;
