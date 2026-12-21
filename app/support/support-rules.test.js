import { describe, expect, it } from "vitest";
import { blockingRule, classifyDepartment, cleanRulePattern, isAutoSender, orderNumbersIn, pickOwner, plainSubject, statusAfterCustomerMessage } from "./support-rules.js";

describe("support rules", () => {
  it("finds order numbers written several ways, each once", () => {
    expect(orderNumbersIn("Order UD3304 and #1052, also ud 3304 again, CFS1038")).toEqual([
      { prefix: "UD", digits: "3304" }, { prefix: null, digits: "1052" }, { prefix: "CFS", digits: "1038" },
    ]);
    expect(orderNumbersIn("call me on 07700 900123, ref 12")).toEqual([]);
    expect(orderNumbersIn("Delivery: Order no 1052 / order number: 2200 / Order 3301 / order #4400").map((n) => n.digits)).toEqual(["1052", "2200", "3301", "4400"]);
  });
  it("sorts by keywords, the subject counting double, and says null when nothing matches", () => {
    const depts = [{ name: "Delivery", keywords: ["delivery", "arrive"] }, { name: "Refund", keywords: ["refund"] }, { name: "Old", keywords: ["refund"], active: false }];
    expect(classifyDepartment("Where is my delivery", "it should arrive", depts)).toBe("Delivery");
    expect(classifyDepartment("Refund", "the delivery was fine", depts)).toBe("Refund");
    expect(classifyDepartment("Hi", "just saying thanks", depts)).toBeNull();
  });
  it("tells our own addresses, no-reply senders and blanks from customers", () => {
    expect(isAutoSender("hello@cfsonline.co.uk", ["hello@cfsonline.co.uk"])).toBe(true);
    expect(isAutoSender("no-reply@shop.com")).toBe(true);
    expect(isAutoSender("")).toBe(true);
    expect(isAutoSender("sam@gmail.com", ["hello@cfsonline.co.uk"])).toBe(false);
  });
  it("gives a new ticket to the person with the fewest active tickets, first in the list on a tie", () => {
    const staff = [{ staffId: "a", name: "A" }, { staffId: "b", name: "B" }];
    expect(pickOwner(staff, new Map([["a", 3], ["b", 1]])).name).toBe("B");
    expect(pickOwner(staff, new Map()).name).toBe("A");
    expect(pickOwner([], new Map())).toBeNull();
  });
  it("opens a ticket again when the customer writes, except New and Open which stay", () => {
    expect(statusAfterCustomerMessage("resolved")).toBe("open");
    expect(statusAfterCustomerMessage("pending")).toBe("open");
    expect(statusAfterCustomerMessage("closed")).toBe("open");
    expect(statusAfterCustomerMessage("new")).toBe("new");
  });
  it("strips Re: and Fwd: from subjects", () => {
    expect(plainSubject("RE: Fwd: Where is my order?")).toBe("where is my order?");
  });

  it("blocks mail by an exact address, a domain with its sub-domains, or words in the subject", () => {
    const rules = [{ kind: "sender", pattern: "news@shop.com" }, { kind: "sender", pattern: "carrier.co.uk" }, { kind: "subject", pattern: "your parcel" }];
    expect(blockingRule(rules, { from: "News@Shop.com", subject: "Hi" })).toBe(rules[0]);
    expect(blockingRule(rules, { from: "other@shop.com", subject: "Hi" })).toBeNull();
    expect(blockingRule(rules, { from: "x@alerts.carrier.co.uk", subject: "Hi" })).toBe(rules[1]);
    expect(blockingRule(rules, { from: "x@notcarrier.co.uk", subject: "Hi" })).toBeNull();
    expect(blockingRule(rules, { from: "sam@gmail.com", subject: "Where is YOUR PARCEL" })).toBe(rules[2]);
  });
  it("cleans what is typed for a rule", () => {
    expect(cleanRulePattern("sender", " *@Shop.com ")).toBe("shop.com");
    expect(cleanRulePattern("sender", "@shop.com")).toBe("shop.com");
    expect(cleanRulePattern("subject", "  Out of Office ")).toBe("out of office");
    expect(cleanRulePattern("subject", "   ")).toBeNull();
  });
});
