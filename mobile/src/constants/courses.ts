/**
 * The courses the old learner dashboard lists (its courseDefinitions in templates/Learner/dashboard.html),
 * with the same ids, names, codes and colours. Enrollments in other courses are not shown there, so not here.
 */
export type Course = {
  id: string;
  name: string;
  code: string;
  color: string;
  icon: 'calculator' | 'hands' | 'book' | 'language';
  modules: number;
};

export const COURSES: Course[] = [
  { id: 'math', name: 'Grade 10 Mathematics', code: 'MAT 101', color: '#7c3aed', icon: 'calculator', modules: 25 },
  { id: 'csl', name: 'Grade 10 Community Service Learning (CSL)', code: 'CSL 101', color: '#2e7d32', icon: 'hands', modules: 28 },
  { id: 'english', name: 'Grade 10 English', code: 'ENG 101', color: '#0a2e5c', icon: 'book', modules: 12 },
  { id: 'kiswahili', name: 'Grade 10 Kiswahili', code: 'KSL Grade 10', color: '#16a34a', icon: 'language', modules: 15 },
];

export const courseById = (id: string) => COURSES.find((c) => c.id === id);
