import { describe, expect, it } from "vitest"
import { planSourceIssues, type NutritionPlan } from "./nutrition-data"

const fonte = "Café da manhã 07:30: 2 fatias de pão integral e 1 ovo. Almoço 12:00: 4 colheres de sopa de arroz."
const plano = (foods: { name: string; portion: string; alternatives?: string }[], time = "07:30"): NutritionPlan => ({
  id: "p", name: "Plano", notes: "",
  meals: [{ id: "m1", name: "Café", time, notes: "", foods: foods.map(f => ({ alternatives: "", ...f })) }],
})

describe("planSourceIssues", () => {
  it("não marca itens que estão na fonte, nem horário presente", () => {
    expect(planSourceIssues(plano([{ name: "pão integral", portion: "2 fatias" }, { name: "ovo", portion: "1" }]), fonte)).toEqual([])
  })

  it("marca alimento e porção ausentes da fonte, sem bloquear", () => {
    const issues = planSourceIssues(plano([{ name: "queijo", portion: "2 fatias" }, { name: "ovo", portion: "3 unidades" }]), fonte)
    expect(issues).toEqual([
      { mealId: "m1", foodIndex: 0, field: "name" },
      { mealId: "m1", foodIndex: 1, field: "portion" },
    ])
  })

  it("marca alternativa ausente e horário que não aparece", () => {
    const issues = planSourceIssues(plano([{ name: "ovo", portion: "1", alternatives: "tapioca" }], "09:15"), fonte)
    expect(issues).toContainEqual({ mealId: "m1", foodIndex: 0, field: "alternatives" })
    expect(issues).toContainEqual({ mealId: "m1", field: "time" })
  })

  it("sem texto de fonte, tudo o que foi preenchido fica marcado", () => {
    expect(planSourceIssues(plano([{ name: "ovo", portion: "" }], ""), "")).toEqual([{ mealId: "m1", foodIndex: 0, field: "name" }])
  })
})
