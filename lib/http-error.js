"use strict";
// Error carrying an HTTP status; route handlers map err.status to the response.

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

module.exports = { httpError };
