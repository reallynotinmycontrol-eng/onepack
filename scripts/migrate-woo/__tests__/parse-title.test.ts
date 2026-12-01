import { describe, expect, it } from "vitest";
import { designKey, parseTitle } from "../parse-title";

describe("parseTitle", () => {
  it.each([
    ["DTG / DTF Print On Demand T-Shirt Afro Pride", "TSHIRT", "Afro Pride"],
    ["DTG / DTF Print On Demand T Shirt afro pride", "TSHIRT", "Afro Pride"],
    ["DTG / DTF Print On Demand Hoodie Afro Pride", "HOODIEF", "Afro Pride"],
    ["DTG / DTF Print On Demand Hoodie Front Lion Heart", "HOODIEF", "Lion Heart"],
    ["DTG / DTF Print On Demand Hoodie Back Lion Heart", "HOODIEB", "Lion Heart"],
    ["DTG / DTF Print On Demand Hoodie (Back) Lion Heart", "HOODIEB", "Lion Heart"],
    ["DTG / DTF Print On Demand Sweatshirt Zürich Skyline", "SWEAT", "Zürich Skyline"],
    ["DTG / DTF Print On Demand Sleeveless Shirt Wild Fox", "SLEEVELESS", "Wild Fox"],
    ["DTG / DTF Print On Demand Tank Top Wild Fox", "SLEEVELESS", "Wild Fox"],
    ["DTG / DTF Print On Demand Cap Lion Heart", "CAP", "Lion Heart"],
    ["Full Color Custom Hoodie Printing Rock &#038; Roll", "HOODIEF", "Rock & Roll"],
    ["Afro Pride T-Shirt", "TSHIRT", "Afro Pride"],
  ])("%s", (title, garment, design) => {
    expect(parseTitle(title)).toEqual({ garment, design });
  });

  it("does not mistake a sweatshirt or sleeveless shirt for a T-shirt", () => {
    expect(parseTitle("Sweat Shirt Lion")?.garment).toBe("SWEAT");
    expect(parseTitle("Sleeveless T-Shirt Lion")?.garment).toBe("SLEEVELESS");
  });

  it("returns null when there is no garment or no design", () => {
    expect(parseTitle("Gift Card CHF 50")).toBeNull();
    expect(parseTitle("DTG / DTF Print On Demand T-Shirt")).toBeNull();
  });
});

describe("designKey", () => {
  it("groups names that differ only in case, punctuation or accents", () => {
    expect(designKey("Zürich Skyline")).toBe(designKey("zurich  skyline!"));
    expect(designKey("Rock & Roll")).toBe(designKey("Rock and Roll"));
  });
});

describe("parseTitle bracketed sides", () => {
  it("handles (Front) too", () => {
    expect(parseTitle("Hoodie (Front) Lion Heart")).toEqual({ garment: "HOODIEF", design: "Lion Heart" });
  });
});
