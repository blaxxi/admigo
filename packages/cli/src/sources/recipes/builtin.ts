import { laravel } from "./laravel.js";
import { fastapi } from "./fastapi.js";
import type { Recipe } from "./types.js";

export const builtinRecipes: readonly Recipe[] = [laravel, fastapi];
export const recipeNames = ["laravel", "fastapi"] as const;

export function builtinRecipe(name?: string): Recipe | undefined {
  return builtinRecipes.find((recipe) => recipe.name === name);
}
