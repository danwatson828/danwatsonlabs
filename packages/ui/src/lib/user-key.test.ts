import { afterEach, describe, expect, it } from "vitest";
import { clearUserKey, getUserKey, setUserKey, USER_KEY_HEADER, userKeyHeaders } from "./user-key";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe("user key storage", () => {
  it("stores the key in sessionStorage only", () => {
    setUserKey("  sk-ant-test-123  ");
    expect(getUserKey()).toBe("sk-ant-test-123");
    expect(localStorage.length).toBe(0);
    expect(document.cookie).not.toContain("sk-ant");
  });

  it("clears the key", () => {
    setUserKey("sk-ant-test-123");
    clearUserKey();
    expect(getUserKey()).toBeNull();
  });

  it("treats a blank key as clearing", () => {
    setUserKey("sk-ant-test-123");
    setUserKey("   ");
    expect(getUserKey()).toBeNull();
  });

  it("builds the request header only when a key is set", () => {
    expect(userKeyHeaders()).toEqual({});
    setUserKey("sk-ant-test-123");
    expect(userKeyHeaders()).toEqual({ [USER_KEY_HEADER]: "sk-ant-test-123" });
  });
});
