import { asArray } from "./data";

// Shared by resume.routes.ts (GET /api/resume) and profile.routes.ts (GET
// /api/profile) so both endpoints format the persisted Resume/ResumeVersion
// record identically instead of maintaining two copies.
export function formatResumeResponse(resumeRecord: any, user: any) {
  if (!resumeRecord) {
    return {
      personal_info: {
        full_name: user?.name || "Candidate",
        email: user?.email || "",
        phone: user?.profile?.phone || "",
        location: user?.profile?.location || "",
        linkedin: user?.profile?.linkedin || "",
        github: user?.profile?.github || "",
        portfolio: user?.profile?.portfolio || "",
      },
      summary: "",
      education: [],
      experience: [],
      projects: [],
      certifications: [],
      technical_skills: [],
      soft_skills: [],
      achievements: [],
      languages: [],
    };
  }

  let contactInfo: any = {};
  let experience: any[] = [];
  let education: any[] = [];
  let skills: any[] = [];
  let projects: any[] = [];
  let certifications: any[] = [];

  try { contactInfo = resumeRecord.contactInfo ? JSON.parse(resumeRecord.contactInfo) : {}; } catch { contactInfo = {}; }
  try { experience = resumeRecord.experience ? JSON.parse(resumeRecord.experience) : []; } catch { experience = []; }
  try { education = resumeRecord.education ? JSON.parse(resumeRecord.education) : []; } catch { education = []; }
  try { skills = resumeRecord.skills ? JSON.parse(resumeRecord.skills) : []; } catch { skills = []; }
  try { projects = resumeRecord.projects ? JSON.parse(resumeRecord.projects) : []; } catch { projects = []; }
  try { certifications = resumeRecord.certifications ? JSON.parse(resumeRecord.certifications) : []; } catch { certifications = []; }

  // soft_skills / achievements / languages aren't extracted into their own
  // stringified fields by db.resumes.flattenRecord — they only live on the
  // raw content object it passes through. Read them from there instead of
  // fabricating placeholder values.
  const rawContent = resumeRecord.content && typeof resumeRecord.content === "object" ? resumeRecord.content : {};

  return {
    id: resumeRecord.id,
    target_role: resumeRecord.targetRole,
    personal_info: {
      full_name: contactInfo.full_name || contactInfo.name || user?.name || "Candidate",
      email: contactInfo.email || user?.email || "",
      phone: contactInfo.phone || user?.profile?.phone || "",
      location: contactInfo.location || user?.profile?.location || "",
      linkedin: contactInfo.linkedin || user?.profile?.linkedin || "",
      github: contactInfo.github || user?.profile?.github || "",
      portfolio: contactInfo.portfolio || user?.profile?.portfolio || "",
    },
    summary: resumeRecord.summary || "",
    experience,
    education,
    projects,
    certifications,
    technical_skills: Array.isArray(skills) ? skills : [],
    soft_skills: asArray(rawContent.soft_skills),
    achievements: asArray(rawContent.achievements),
    languages: asArray(rawContent.languages),
    ats_score: resumeRecord.atsScore,
  };
}

export function calculateResumeScore(profile: any) {
  if (!profile) {
    return {
      resume_score: 0,
      grade: "Incomplete",
      strengths: [],
      weaknesses: ["No resume information entered yet. Upload or draft your resume to generate an evaluation."],
      breakdown: {
        personal_information: 0,
        summary: 0,
        education: 0,
        experience: 0,
        projects: 0,
        technical_skills: 0,
        certifications: 0,
      },
    };
  }

  let score = 0;
  const breakdown: Record<string, number> = {};
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  const personal = profile.personal_info || profile.contactInfo || {};
  let personalScore = 0;
  if (personal.full_name || personal.name) personalScore += 3;
  if (personal.email) personalScore += 3;
  if (personal.phone) personalScore += 3;
  if (personal.linkedin) {
    personalScore += 3;
    strengths.push("LinkedIn profile linked");
  } else {
    weaknesses.push("Add your verified LinkedIn profile URL");
  }
  if (personal.github) {
    personalScore += 4;
    strengths.push("GitHub repository link included");
  } else {
    weaknesses.push("Add your GitHub portfolio URL");
  }
  score += personalScore;
  breakdown.personal_information = personalScore;

  let summaryScore = 0;
  if (profile.summary && typeof profile.summary === "string") {
    const words = profile.summary.trim().split(/\s+/).filter(Boolean).length;
    if (words >= 35) {
      summaryScore = 10;
      strengths.push("Comprehensive impact-focused executive summary");
    } else if (words >= 15) {
      summaryScore = 7;
      strengths.push("Good professional summary");
    } else if (words > 0) {
      summaryScore = 4;
      weaknesses.push("Expand summary with quantified career achievements");
    }
  }
  if (summaryScore === 0) {
    weaknesses.push("Include a strong professional summary");
  }
  score += summaryScore;
  breakdown.summary = summaryScore;

  const education = Array.isArray(profile.education) ? profile.education.filter((e: any) => e && (e.degree || e.institution)) : [];
  const educationScore = Math.min(education.length * 5, 10);
  if (educationScore > 0) strengths.push("Educational background documented");
  else weaknesses.push("Add educational degrees or certifications");
  score += educationScore;
  breakdown.education = educationScore;

  const experience = Array.isArray(profile.experience) ? profile.experience.filter((e: any) => e && (e.company || e.role)) : [];
  const experienceScore = Math.min(experience.length * 10, 20);
  if (experienceScore >= 10) strengths.push("Demonstrated work experience with bullet metrics");
  else weaknesses.push("Add detailed work experience or project leadership");
  score += experienceScore;
  breakdown.experience = experienceScore;

  const projects = Array.isArray(profile.projects) ? profile.projects.filter((p: any) => p && (p.title || p.name)) : [];
  const projectScore = Math.min(projects.length * 5, 20);
  if (projectScore >= 10) strengths.push(`${projects.length} relevant technical project(s) showcased`);
  else weaknesses.push("Add at least 2 full-stack or systems projects with live links");
  score += projectScore;
  breakdown.projects = projectScore;

  const technicalSkills = Array.isArray(profile.technical_skills || profile.skills) ? (profile.technical_skills || profile.skills).filter(Boolean) : [];
  const skillScore = Math.min(technicalSkills.length, 15);
  if (skillScore >= 10) strengths.push("Diverse and modern technical stack");
  else weaknesses.push("Expand technical skills with relevant libraries and cloud tools");
  score += skillScore;
  breakdown.technical_skills = skillScore;

  const certs = Array.isArray(profile.certifications) ? profile.certifications.filter((c: any) => c && (c.name || typeof c === "string")) : [];
  const certScore = Math.min(certs.length * 2.5, 5);
  if (certScore > 0) strengths.push("Industry certifications included");
  score += certScore;
  breakdown.certifications = certScore;

  const rawPercent = Math.round((score / 96) * 100);
  const normalizedScore = Math.min(Math.max(rawPercent, 0), 98);
  let grade = "Needs Improvement";
  if (normalizedScore >= 90) grade = "Excellent";
  else if (normalizedScore >= 75) grade = "Good";
  else if (normalizedScore >= 60) grade = "Average";
  else if (normalizedScore === 0) grade = "Not Started";

  return {
    resume_score: normalizedScore,
    grade,
    strengths,
    weaknesses,
    breakdown,
  };
}
