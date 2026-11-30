import { describe, expect, it } from "vitest";

import { ApiRequestError, isNetworkError, isServiceUnavailable } from "../api";

describe("API failure classification", () => {
	it("treats a thrown fetch as a network failure", () => {
		const error = new ApiRequestError("unreachable", 0);
		expect(isNetworkError(error)).toBe(true);
		expect(isServiceUnavailable(error)).toBe(true);
	});

	it("treats server errors as service failures", () => {
		expect(isServiceUnavailable(new ApiRequestError("down", 500))).toBe(true);
		expect(isServiceUnavailable(new ApiRequestError("down", 503))).toBe(true);
	});

	it("does not hide ordinary client errors behind a connection screen", () => {
		expect(isServiceUnavailable(new ApiRequestError("missing", 404))).toBe(false);
		expect(isServiceUnavailable(new ApiRequestError("expired", 401))).toBe(false);
		expect(isNetworkError(new ApiRequestError("expired", 401))).toBe(false);
	});

	it("ignores errors that did not come from the API client", () => {
		expect(isServiceUnavailable(new Error("boom"))).toBe(false);
		expect(isNetworkError(null)).toBe(false);
	});
});
