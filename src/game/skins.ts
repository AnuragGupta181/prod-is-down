// Hoodie colours the player can buy with banked coffee.
export interface Skin {
  id: string;
  name: string;
  color: string;
  cost: number;
}

export const SKINS: Skin[] = [
  { id: 'oncall', name: 'On-call Green', color: '#1f9d5c', cost: 0 },
  { id: 'pager', name: 'Pager Amber', color: '#d98a1c', cost: 150 },
  { id: 'incident', name: 'Incident Red', color: '#c0392b', cost: 300 },
  { id: 'terminal', name: 'Terminal Black', color: '#20262c', cost: 500 },
  { id: 'cloud', name: 'Cloud Blue', color: '#2f7fd1', cost: 800 },
  { id: 'intern', name: 'Intern Pink', color: '#e0609a', cost: 1200 },
  { id: 'founder', name: 'Founder Gold', color: '#e8c547', cost: 2500 },
];
