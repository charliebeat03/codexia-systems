export type DiscoveryQuestionType = 'short_text'|'long_text'|'email'|'number'|'date'|'single_choice'|'multiple_choice'|'yes_no'|'file'
export type DiscoveryQuestion = {
  id:string; title:string; type:DiscoveryQuestionType; required:boolean; allowOther:boolean
  options:string[]; help:string; condition:{questionTitle:string;equals:string;questionId?:string}|null; line:number
}
export type DiscoveryForm = { title:string; description:string; sections:{id:string;title:string;questions:DiscoveryQuestion[]}[] }
export function parseDiscoveryForm(source:string):DiscoveryForm
export function validateDiscoveryForm(form:DiscoveryForm):string[]
