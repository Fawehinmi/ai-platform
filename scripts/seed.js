/* AI-BBI test data: empties every collection, then fills them with realistic sample data. */
process.env.REMINDERS_ENABLED = 'false';
process.env.PEER_REVIEW_SWEEP_ENABLED = 'false';
process.env.DEADLINE_REMINDERS_ENABLED = 'false';

function loadAppModule() {
  for (const candidate of ['../dist/app.module', '../dist/src/app.module']) {
    try {
      return require(candidate);
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND' || !String(error.message).includes('app.module')) throw error;
    }
  }
  throw new Error('Could not find the built app. Run npm run build first.');
}

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const now = new Date();
const days = (n) => new Date(now.getTime() + n * DAY);
const utcDate = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';
const md = (...lines) => lines.join('\n');

/** Midnight UTC on the Monday a given number of weeks ago */
function mondayWeeksAgo(weeks) {
  const base = new Date(now.getTime() - weeks * 7 * DAY);
  const day = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
}

/** The same due-date rule the backend uses: Lagos time, UTC+1 */
function dueAt(start, week, offset = 4, time = '23:59') {
  const [h, m] = time.split(':').map(Number);
  return new Date(start.getTime() + ((week - 1) * 7 + offset) * DAY + (h * 60 + m - 60) * MINUTE);
}

const ROLE_ORDER = ['SUPER_ADMIN', 'ADMIN', 'COORDINATOR', 'INSTRUCTOR', 'STUDENT'];
const highestRole = (roles) => ROLE_ORDER.find((role) => roles.includes(role)) || 'STUDENT';

(async () => {
  const confirm = (process.argv.find((arg) => arg.startsWith('--confirm=')) || '').slice('--confirm='.length);
  const { NestFactory } = require('@nestjs/core');
  const { getConnectionToken } = require('@nestjs/mongoose');
  const { AppModule } = loadAppModule();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const connection = app.get(getConnectionToken());
  const M = connection.models;
  const dbName = connection.db.databaseName;

  const stop = async (message) => {
    console.error(message);
    await app.close();
    process.exit(1);
  };
  if (confirm !== dbName) return stop(`Stopped: you typed "${confirm}" but the database is "${dbName}". Nothing was changed.`);
  if (process.env.NODE_ENV === 'production') return stop('Stopped: NODE_ENV is production. Nothing was changed.');
  const founderEmail = (process.env.DEFAULT_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!founderEmail) return stop('Stopped: DEFAULT_ADMIN_EMAIL is not set in .env. Nothing was changed.');

  const founderBefore = await M.User.findOne({ email: founderEmail }).lean();

  // ------------------------------------------------------------ Empty everything
  for (const name of Object.keys(M)) await M[name].deleteMany({});
  console.log(`Emptied ${Object.keys(M).length} collections in "${dbName}"`);

  // ------------------------------------------------------------ Settings, levels, skills
  await M.PlatformSettings.create({
    key: 'global',
    instituteName: 'AI-BBI',
    tagline: 'Practical AI education, built in Lagos',
    contactEmail: 'hello@aibbi.test',
    phone: '+234 803 000 0000',
    whatsapp: '+234 803 000 0000',
    address: '12 Admiralty Way, Lekki Phase 1, Lagos',
    socials: { instagram: 'https://instagram.com/aibbi', linkedin: 'https://linkedin.com/company/aibbi' },
  });

  const [beginner, intermediate, advanced] = await M.LearnerLevel.insertMany([
    { name: 'Beginner', description: 'No experience needed.', order: 1 },
    { name: 'Intermediate', description: 'Comfortable with the basics of Python.', order: 2 },
    { name: 'Advanced', description: 'Ready for models, data pipelines and projects.', order: 3 },
  ]);

  const [skPython, skData, skML, skElectronics, skArduino] = await M.Skill.insertMany([
    { name: 'Python basics', category: 'Programming', description: 'Variables, loops, functions and lists.' },
    { name: 'Data handling', category: 'Data', description: 'Loading, cleaning and summarising data with pandas.' },
    { name: 'Machine learning fundamentals', category: 'Machine learning', description: 'Training and evaluating simple models.' },
    { name: 'Electronics basics', category: 'Electronics', description: 'Circuits, voltage, resistors and LEDs.' },
    { name: 'Arduino programming', category: 'Embedded', description: 'Writing sketches for an Arduino board.' },
  ]);

  // ------------------------------------------------------------ People
  const year = now.getFullYear();
  let studentNumber = 9000;
  const studentId = () => `AIBBI/${year}/${++studentNumber}`;
  let referral = 100;
  const U = {};
  const people = [
    ['founder', founderEmail, founderBefore?.firstName || 'Founder', founderBefore?.lastName || '', ['SUPER_ADMIN']],
    ['admin', 'admin@aibbi.test', 'Grace', 'Okafor', ['ADMIN']],
    ['ngozi', 'ngozi@aibbi.test', 'Ngozi', 'Eze', ['COORDINATOR']],
    ['tunde', 'tunde@aibbi.test', 'Tunde', 'Bakare', ['INSTRUCTOR']],
    ['amaka', 'amaka@aibbi.test', 'Amaka', 'Nwosu', ['INSTRUCTOR']],
    ['chidi', 'chidi@aibbi.test', 'Chidi', 'Okeke', ['STUDENT'], { studentId: studentId() }],
    ['fatima', 'fatima@aibbi.test', 'Fatima', 'Bello', ['STUDENT'], { studentId: studentId() }],
    ['emeka', 'emeka@aibbi.test', 'Emeka', 'Obi', ['STUDENT'], { studentId: studentId() }],
    ['kemi', 'kemi@aibbi.test', 'Kemi', 'Ajayi', ['STUDENT'], { studentId: studentId() }],
    ['ibrahim', 'ibrahim@aibbi.test', 'Ibrahim', 'Sani', ['STUDENT'], { studentId: studentId() }],
    ['bisi', 'bisi@aibbi.test', 'Bisi', 'Adeyemi', ['STUDENT']],
    ['yusuf', 'yusuf@aibbi.test', 'Yusuf', 'Musa', ['STUDENT']],
    ['zainab', 'zainab@aibbi.test', 'Zainab', 'Lawal', ['STUDENT']],
    ['tolu', 'tolu@aibbi.test', 'Tolu', 'Martins', ['STUDENT']],
    ['ada', 'ada@aibbi.test', 'Ada', 'Nnamdi', ['STUDENT'], { onboardingCompleted: false }],
  ];
  for (const [key, email, firstName, lastName, roles, extra] of people) {
    U[key] = await M.User.create({
      email,
      firstName,
      lastName,
      roles,
      role: highestRole(roles),
      phone: `+23480300${String(referral).padStart(5, '0')}`,
      isActive: true,
      isVerified: true,
      onboardingCompleted: true,
      referralCode: `${firstName.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5)}${++referral}`,
      ...(roles.includes('STUDENT') ? { levelId: beginner._id } : {}),
      ...(extra || {}),
    });
  }

  // ------------------------------------------------------------ Programmes and cohorts
  const aiLevels = [
    { name: 'Level 1: Foundations', description: 'Python and thinking like a programmer.', order: 1 },
    { name: 'Level 2: Working with data', description: 'Loading, cleaning and exploring data.', order: 2 },
    { name: 'Level 3: Machine learning', description: 'Training and judging your first models.', order: 3 },
  ];
  const aiFoundations = await M.Programme.create({
    title: 'AI Foundations',
    slug: 'ai-foundations',
    summary: 'From your first line of Python to your first machine learning model, in six months.',
    description: md(
      'AI Foundations takes complete beginners to the point where they can build and explain a simple machine learning model.',
      '',
      'You learn by doing: weekly lessons, live classes, assignments marked by instructors, and a final project.'
    ),
    duration: '6 months',
    targetAudience: 'School leavers, graduates and professionals new to programming.',
    entryRequirements: 'A laptop and a reliable internet connection. No coding experience needed.',
    learningOutcomes: ['Write clear Python programs', 'Clean and explore real data with pandas', 'Train and evaluate a simple machine learning model'],
    certificateType: 'professional_diploma',
    learningModes: ['online', 'hybrid'],
    coordinators: [U.ngozi._id],
    levels: aiLevels,
    isPublished: true,
    order: 1,
    selfPacedOpen: true,
    selfPacedPrice: 60000,
    accessMonths: 12,
    renewalPrice: 20000,
  });
  const [lvl1, lvl2, lvl3] = aiFoundations.levels;

  const robotics = await M.Programme.create({
    title: 'Robotics and IoT',
    slug: 'robotics-and-iot',
    summary: 'Build real circuits and program an Arduino, in a free four-week bootcamp.',
    description: 'A hands-on introduction to electronics and Arduino, with lab sessions at the AI-BBI lab in Lekki.',
    duration: '4 weeks',
    targetAudience: 'Secondary school students and anyone curious about hardware.',
    entryRequirements: 'None.',
    learningOutcomes: ['Build simple circuits safely', 'Write and upload Arduino sketches'],
    certificateType: 'micro_credential',
    learningModes: ['physical', 'hybrid'],
    coordinators: [U.ngozi._id],
    levels: [{ name: 'Level 1: Electronics and Arduino', description: 'Circuits, sensors and code.', order: 1 }],
    isPublished: true,
    order: 2,
  });

  const cohortStart = mondayWeeksAgo(3);
  const cohortEnd = new Date(cohortStart.getTime() + 24 * 7 * DAY);
  const running = await M.Cohort.create({
    programmeId: aiFoundations._id,
    name: `${new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(cohortStart)} ${cohortStart.getUTCFullYear()}`,
    startDate: cohortStart,
    endDate: cohortEnd,
    applicationDeadline: new Date(cohortStart.getTime() - 7 * DAY),
    mode: 'hybrid',
    venue: 'AI-BBI Lab, 12 Admiralty Way, Lekki, Lagos',
    meetingInfo: 'Online classes on Google Meet. Lab days in Lekki once a month.',
    capacity: 30,
    coordinators: [U.ngozi._id],
    status: 'running',
    price: 150000,
    instalmentCount: 3,
  });
  const openCohort = await M.Cohort.create({
    programmeId: aiFoundations._id,
    name: 'February 2027',
    startDate: utcDate(2027, 2, 1),
    endDate: utcDate(2027, 7, 30),
    applicationDeadline: utcDate(2027, 1, 15),
    mode: 'online',
    meetingInfo: 'Online classes on Google Meet, Tuesdays and Thursdays, 6 pm.',
    capacity: 25,
    coordinators: [U.ngozi._id],
    status: 'open',
    price: 150000,
    instalmentCount: 3,
  });
  const freeCohort = await M.Cohort.create({
    programmeId: robotics._id,
    name: 'January 2027 bootcamp',
    startDate: utcDate(2027, 1, 11),
    endDate: utcDate(2027, 2, 5),
    applicationDeadline: utcDate(2027, 1, 8),
    mode: 'physical',
    venue: 'AI-BBI Lab, 12 Admiralty Way, Lekki, Lagos',
    capacity: 20,
    coordinators: [U.ngozi._id],
    status: 'open',
    price: 0,
    instalmentCount: 1,
  });

  // ------------------------------------------------------------ Courses, modules, lessons
  const L = {
    video: (title, youtubeId, minutes, extra = {}) => ({ title, contentType: 'video', embedUrl: `https://www.youtube.com/embed/${youtubeId}`, estimatedDuration: minutes, ...extra }),
    text: (title, textContent, minutes, extra = {}) => ({ title, contentType: 'text', textContent, estimatedDuration: minutes, ...extra }),
    coding: (title, textContent, solutionContent, minutes, extra = {}) => ({
      title,
      contentType: 'coding',
      textContent,
      starterUrl: 'https://colab.research.google.com/',
      solutionContent,
      estimatedDuration: minutes,
      ...extra,
    }),
    pdf: (title, fileName, minutes) => ({ title, contentType: 'pdf', fileUrl: PDF, fileName, estimatedDuration: minutes }),
    link: (title, externalUrl, textContent, minutes) => ({ title, contentType: 'link', externalUrl, textContent, estimatedDuration: minutes }),
    lab: (title, textContent, minutes) => ({ title, contentType: 'lab', textContent, fileUrl: PDF, fileName: 'lab-manual.pdf', estimatedDuration: minutes }),
    project: (title, textContent, minutes) => ({ title, contentType: 'project', textContent, estimatedDuration: minutes }),
  };

  async function buildCourse(fields, modules) {
    const course = await M.Course.create({ isPublished: true, createdBy: U.founder._id, ...fields });
    const sections = [];
    for (const [index, module] of modules.entries()) {
      const section = await M.Section.create({
        courseId: course._id,
        title: module.title,
        description: module.description || '',
        order: index + 1,
        weekNumber: module.week ?? null,
        isPublished: true,
      });
      const lessons = await M.Lesson.insertMany(
        module.lessons.map((lesson, position) => ({ isPublished: true, isFree: false, ...lesson, sectionId: section._id, courseId: course._id, order: position + 1 }))
      );
      sections.push({ section, lessons });
    }
    return { course, sections, lessons: sections.flatMap((entry) => entry.lessons) };
  }

  const python = await buildCourse(
    {
      title: 'Python for AI',
      description: 'Learn Python the practical way, with the parts you need for data and AI.',
      levelId: beginner._id,
      order: 1,
      price: 0,
      programmeId: aiFoundations._id,
      programmeLevelId: lvl1._id,
      programmeOnly: true,
      instructors: [U.tunde._id],
      grantedSkills: [skPython._id],
    },
    [
      {
        week: 1,
        title: 'Getting started',
        lessons: [
          L.video('Why Python for AI', 'rfscVS0vtbw', 12, { isFree: true }),
          L.text(
            'Variables and types',
            md(
              '## Variables hold values',
              '',
              'A variable is a name that points to a value.',
              '',
              '```python',
              'name = "Ada"',
              'age = 21',
              'height = 1.68',
              'print(name, age, height)',
              '```',
              '',
              'Python works out the type for you: `str`, `int` and `float` here.',
              '',
              '## Try it',
              '',
              'Change the values and run the code again. What happens if you print `age + 1`?'
            ),
            15
          ),
          L.coding(
            'Your first program',
            md('## Exercise', '', 'Ask for a temperature in Celsius and print it in Fahrenheit.', '', 'Use `input()`, `float()` and `print()`.'),
            md('```python', 'celsius = float(input("Temperature in Celsius: "))', 'fahrenheit = celsius * 9 / 5 + 32', 'print(f"{celsius} C is {fahrenheit} F")', '```'),
            20
          ),
        ],
      },
      {
        week: 2,
        title: 'Making decisions and repeating',
        lessons: [
          L.text(
            'If statements and loops',
            md(
              '## Decisions',
              '',
              '```python',
              'score = 72',
              'if score >= 50:',
              '    print("Pass")',
              'else:',
              '    print("Try again")',
              '```',
              '',
              '## Loops',
              '',
              '```python',
              'for day in ["Mon", "Tue", "Wed"]:',
              '    print(day)',
              '```'
            ),
            20
          ),
          L.pdf('Python cheat sheet', 'python-cheat-sheet.pdf', 10),
          L.link('Python docs: control flow', 'https://docs.python.org/3/tutorial/controlflow.html', 'Read sections 4.1 to 4.4. Skip the rest for now.', 15),
        ],
      },
      {
        week: 3,
        title: 'Functions and lists',
        lessons: [
          L.video('Functions in 15 minutes', 'rfscVS0vtbw', 15),
          L.coding(
            'Working with a list of scores',
            md('## Exercise', '', 'Load the scores file attached below, then print the average, highest and lowest score.'),
            md('```python', 'scores = [72, 45, 90, 61, 88]', 'print(sum(scores) / len(scores), max(scores), min(scores))', '```'),
            25,
            { attachments: [{ title: 'Class scores', url: 'https://people.sc.fsu.edu/~jburkardt/data/csv/grades.csv', kind: 'dataset', format: 'csv', sizeBytes: 1024 }] }
          ),
        ],
      },
      {
        week: 4,
        title: 'Putting it together',
        lessons: [
          L.text('Reading and writing files', md('## Files', '', '```python', 'with open("notes.txt", "w") as file:', '    file.write("Hello")', '```'), 15),
          L.project('Mini project: a quiz game', md('## Brief', '', 'Build a quiz game that asks five questions and prints the score at the end.', '', 'Hand it in on the project activity.'), 60),
        ],
      },
    ]
  );

  const pandas = await buildCourse(
    {
      title: 'Data with Pandas',
      description: 'Load, clean and explore real data.',
      levelId: intermediate._id,
      order: 2,
      programmeId: aiFoundations._id,
      programmeLevelId: lvl2._id,
      programmeOnly: true,
      instructors: [U.tunde._id],
      requiredSkills: [skPython._id],
      grantedSkills: [skData._id],
    },
    [
      { week: 5, title: 'DataFrames', lessons: [L.video('Meet pandas', 'vmEHCJofslg', 20), L.text('Selecting rows and columns', md('```python', 'df[df["score"] > 50]', '```'), 15)] },
      { week: 6, title: 'Cleaning data', lessons: [L.text('Missing values', md('Use `df.isna()` to find gaps and `df.fillna()` to fill them.'), 15)] },
    ]
  );

  const ml = await buildCourse(
    {
      title: 'Intro to Machine Learning',
      description: 'Train your first models and learn how to tell if they are any good.',
      levelId: advanced._id,
      order: 3,
      programmeId: aiFoundations._id,
      programmeLevelId: lvl3._id,
      programmeOnly: true,
      instructors: [U.tunde._id],
      requiredSkills: [skData._id],
      grantedSkills: [skML._id],
    },
    [
      { week: 9, title: 'What a model learns', lessons: [L.video('But what is a neural network?', 'aircAruvnKk', 19)] },
      { week: 10, title: 'Training and testing', lessons: [L.text('Train, test, repeat', md('Never judge a model on the data it trained on.'), 15)] },
    ]
  );

  const arduino = await buildCourse(
    {
      title: 'Arduino from Zero',
      description: 'Circuits and code, one blinking LED at a time.',
      levelId: beginner._id,
      order: 4,
      programmeId: robotics._id,
      programmeLevelId: robotics.levels[0]._id,
      programmeOnly: true,
      instructors: [U.amaka._id],
      grantedSkills: [skElectronics._id, skArduino._id],
    },
    [
      { week: 1, title: 'Your first circuit', lessons: [L.video('Arduino in 100 seconds', '1ENiVwk8idM', 3), L.lab('Lab 1: blink an LED', md('## You need', '', '- Arduino Uno', '- 1 LED', '- 220 ohm resistor'), 45)] },
      { week: 2, title: 'Reading sensors', lessons: [L.text('Analogue and digital inputs', md('Use `analogRead()` for sensors that give a range of values.'), 15)] },
    ]
  );

  const prompts = await buildCourse(
    {
      title: 'Prompt Engineering Essentials',
      description: 'Get reliable, useful answers from AI assistants at work.',
      levelId: beginner._id,
      order: 5,
      price: 15000,
      instructors: [U.tunde._id],
    },
    [
      { title: 'Clear instructions', lessons: [L.text('Say what you want', md('Be specific about the task, the audience and the format.'), 10, { isFree: true }), L.text('Give examples', md('Show the model one good example of what you want.'), 10)] },
      { title: 'Checking the output', lessons: [L.text('Trust, but verify', md('Always check facts and figures before you use them.'), 10)] },
    ]
  );

  const aiForEveryone = await buildCourse(
    {
      title: 'AI for Everyone',
      description: 'A free, plain-language introduction to what AI can and cannot do.',
      levelId: beginner._id,
      order: 6,
      price: 0,
      instructors: [U.tunde._id],
    },
    [{ title: 'What is AI?', lessons: [L.video('How machines learn', 'aircAruvnKk', 19, { isFree: true }), L.text('AI in Nigeria today', md('From fintech fraud checks to crop disease apps, AI is already here.'), 10, { isFree: true })] }]
  );

  // Placement questions, so applying to the February cohort shows the test
  await M.PlacementQuestion.insertMany([
    { skillId: skPython._id, levelId: beginner._id, questionText: 'What does print("2" + "3") show?', questionType: 'multiple_choice', options: [{ id: 'a', text: '5' }, { id: 'b', text: '23', isCorrect: true }, { id: 'c', text: 'An error' }], isActive: true },
    { skillId: skPython._id, levelId: beginner._id, questionText: 'Python uses indentation to mark blocks of code.', questionType: 'true_false', options: [{ id: 'true', text: 'True', isCorrect: true }, { id: 'false', text: 'False' }], correctAnswer: 'true', isActive: true },
    { skillId: skData._id, levelId: intermediate._id, questionText: 'Which pandas method shows the first five rows?', questionType: 'fill_in_the_gap', correctAnswer: 'head', isActive: true },
  ]);

  // ------------------------------------------------------------ Activities
  const sectionOf = (built, week) => built.sections.find((entry) => entry.section.weekNumber === week).section._id;
  const standardLevels = (max) => [
    { label: 'Excellent', points: max },
    { label: 'Good', points: Math.round(max * 0.7) },
    { label: 'Needs work', points: Math.round(max * 0.4) },
    { label: 'Missing', points: 0 },
  ];
  const base = (course, sectionId, extra) => ({ courseId: course._id, sectionId, isPublished: true, createdBy: U.tunde._id, ...extra });

  const quiz = await M.Activity.create(
    base(python.course, sectionOf(python, 1), {
      title: 'Python basics check',
      instructions: 'Four quick questions on week 1. You can retry as often as you like.',
      kind: 'quiz',
      category: 'quizzes',
      order: 1,
      maxPoints: 4,
      passPercent: 60,
      dueWeek: 1,
      questions: [
        { type: 'single_choice', text: 'Which of these is a valid variable name in Python?', options: [{ id: 'a', text: '2nd_place' }, { id: 'b', text: 'second_place', isCorrect: true }, { id: 'c', text: 'second-place' }, { id: 'd', text: 'class' }], explanation: 'Names cannot start with a digit, contain hyphens, or be keywords.' },
        { type: 'multiple_choice', text: 'Which of these are Python data types?', options: [{ id: 'a', text: 'int', isCorrect: true }, { id: 'b', text: 'float', isCorrect: true }, { id: 'c', text: 'decimal number' }, { id: 'd', text: 'str', isCorrect: true }] },
        { type: 'true_false', text: 'Python marks blocks of code with indentation.', options: [{ id: 'true', text: 'True', isCorrect: true }, { id: 'false', text: 'False' }] },
        { type: 'fill_gap', text: 'The function that shows text on the screen is ____.', acceptedAnswers: ['print', 'print()'] },
      ],
    })
  );

  const assignment = await M.Activity.create(
    base(python.course, sectionOf(python, 2), {
      title: 'Temperature converter',
      instructions: md('Write a program that converts Celsius to Fahrenheit and back.', '', 'Hand in your `.py` file, or paste your code, and explain in two or three sentences how it works.'),
      kind: 'assignment',
      category: 'assignments',
      order: 1,
      maxPoints: 20,
      passPercent: 60,
      dueWeek: 2,
      submission: { allowFiles: true, allowLinks: true, allowText: true, acceptedFormats: ['pdf', 'docx', 'py', 'txt'], maxFiles: 3 },
      rubric: [
        { title: 'Works correctly', description: 'Both conversions give the right answers.', maxPoints: 10, levels: standardLevels(10) },
        { title: 'Clear code', description: 'Good names, no repetition.', maxPoints: 5, levels: standardLevels(5) },
        { title: 'Explanation', description: 'Explains how it works in plain words.', maxPoints: 5, levels: standardLevels(5) },
      ],
    })
  );

  const coding = await M.Activity.create(
    base(python.course, sectionOf(python, 3), {
      title: 'Exam score analysis',
      instructions: 'Using the class scores file, print the average, highest and lowest scores, and how many people passed (50 or more). Share a Colab or GitHub link.',
      kind: 'coding',
      category: 'assignments',
      order: 1,
      maxPoints: 10,
      dueWeek: 3,
      submission: { allowFiles: true, allowLinks: true, allowText: true, acceptedFormats: ['py', 'ipynb', 'txt'], maxFiles: 2 },
    })
  );

  const timedTest = await M.Activity.create(
    base(python.course, sectionOf(python, 4), {
      title: 'Week 4 checkpoint',
      instructions: 'Three questions, 10 minutes, one attempt. The last question is marked by your instructor.',
      kind: 'timed_test',
      category: 'quizzes',
      order: 1,
      maxPoints: 8,
      timeLimitMinutes: 10,
      maxAttempts: 1,
      shuffleQuestions: false,
      opensWeek: 4,
      dueWeek: 4,
      questions: [
        { type: 'single_choice', text: 'What does len([3, 5, 7]) return?', options: [{ id: 'a', text: '3', isCorrect: true }, { id: 'b', text: '7' }, { id: 'c', text: '15' }] },
        { type: 'short_answer', text: 'In one sentence: what is a loop for?', keywords: ['repeat'], points: 2 },
        { type: 'long_answer', text: 'Explain the difference between a list and a dictionary, with an example of when you would use each.', points: 5 },
      ],
    })
  );

  const project = await M.Activity.create(
    base(python.course, sectionOf(python, 4), {
      title: 'Project: quiz game',
      instructions: md('Build a quiz game that asks five questions and prints the score.', '', 'Share a GitHub link and a short README explaining how to run it.'),
      kind: 'project',
      category: 'project',
      order: 2,
      maxPoints: 20,
      isRequired: true,
      dueWeek: 6,
      selfPacedPeerReview: true,
      submission: { allowFiles: true, allowLinks: true, allowText: false, acceptedFormats: ['py', 'zip', 'pdf'], maxFiles: 3 },
      rubric: [
        { title: 'It works', maxPoints: 10, levels: standardLevels(10) },
        { title: 'Code quality', maxPoints: 5, levels: standardLevels(5) },
        { title: 'README', maxPoints: 5, levels: standardLevels(5) },
      ],
    })
  );

  await M.Activity.create(
    base(ml.course, sectionOf(ml, 10), {
      title: 'Final exam',
      instructions: 'Thirty minutes, one attempt. Answers are shown after the due date.',
      kind: 'final_exam',
      category: 'exam',
      order: 1,
      maxPoints: 3,
      isRequired: true,
      timeLimitMinutes: 30,
      maxAttempts: 1,
      shuffleQuestions: true,
      revealAnswers: 'after_close',
      opensWeek: 10,
      dueWeek: 10,
      questions: [
        { type: 'single_choice', text: 'Why do we keep a test set?', options: [{ id: 'a', text: 'To judge the model on data it has not seen', isCorrect: true }, { id: 'b', text: 'To train faster' }] },
        { type: 'true_false', text: 'A model that scores 100% on its training data is always good.', options: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False', isCorrect: true }] },
        { type: 'fill_gap', text: 'Learning the training data too closely is called ____.', acceptedAnswers: ['overfitting'] },
      ],
    })
  );

  await M.Activity.create(
    base(arduino.course, sectionOf(arduino, 1), {
      title: 'Lab report: blink an LED',
      instructions: 'Photograph your circuit, upload your sketch, and describe one thing that went wrong and how you fixed it.',
      kind: 'lab_report',
      category: 'assignments',
      order: 1,
      maxPoints: 15,
      dueWeek: 1,
      createdBy: U.amaka._id,
      submission: { allowFiles: true, allowLinks: true, allowText: true, acceptedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'ino'], maxFiles: 4 },
      rubric: [
        { title: 'Working circuit', maxPoints: 10, levels: standardLevels(10) },
        { title: 'Reflection', maxPoints: 5, levels: standardLevels(5) },
      ],
    })
  );

  // ------------------------------------------------------------ Payments, places and enrollments
  let refNumber = 0;
  const reference = () => `SEED-${now.getTime()}-${++refNumber}`;
  const accessUntil = new Date(cohortEnd.getTime() + 365 * DAY);

  async function cohortLearner(user, plan) {
    const application = await M.Application.create({
      userId: user._id,
      programmeId: aiFoundations._id,
      cohortId: running._id,
      status: 'enrolled',
      answers: { phone: user.phone, location: 'Lagos', education: 'BSc', occupation: plan.occupation, programmingExperience: 'none', motivation: 'I want to work in AI.', howHeard: 'Instagram' },
      placement: { takenAt: days(-45), skipped: true, verdicts: [], recommendedLevelId: lvl1._id },
      startLevelId: lvl1._id,
      decidedBy: U.ngozi._id,
      decidedAt: days(-42),
      submittedAt: days(-46),
    });
    const enrollment = await M.ProgrammeEnrollment.create({
      userId: user._id,
      programmeId: aiFoundations._id,
      track: 'cohort',
      cohortId: running._id,
      applicationId: application._id,
      status: 'active',
      startLevelId: lvl1._id,
      currentLevelId: lvl1._id,
      totalPrice: 150000,
      amountPaid: 0,
      instalments: plan.instalments.map((item, index) => ({ number: index + 1, amount: 50000, dueDate: item.due })),
      activatedAt: days(-40),
      accessExpiresAt: accessUntil,
    });
    let paid = 0;
    for (const [index, item] of plan.instalments.entries()) {
      if (!item.paidAt) continue;
      const payment = await M.Payment.create({
        userId: user._id,
        type: 'programme',
        programmeId: aiFoundations._id,
        cohortId: running._id,
        programmeEnrollmentId: enrollment._id,
        purpose: 'instalment',
        instalmentNumber: index + 1,
        description: `AI Foundations, ${running.name} cohort, part ${index + 1} of 3`,
        reference: reference(),
        amount: 50000,
        status: 'success',
        paidAt: item.paidAt,
        appliedAt: item.paidAt,
      });
      enrollment.instalments[index].paidAt = item.paidAt;
      enrollment.instalments[index].paymentId = payment._id;
      paid += 50000;
    }
    enrollment.amountPaid = paid;
    await enrollment.save();
    application.programmeEnrollmentId = enrollment._id;
    await application.save();
    return enrollment;
  }

  const chidiPlace = await cohortLearner(U.chidi, {
    occupation: 'Graduate trainee',
    instalments: [{ due: days(-40), paidAt: days(-41) }, { due: days(-7), paidAt: days(-8) }, { due: days(23) }],
  });
  const fatimaPlace = await cohortLearner(U.fatima, {
    occupation: 'Accountant',
    instalments: [{ due: days(-40), paidAt: days(-40) }, { due: days(2) }, { due: days(32) }],
  });
  const emekaPlace = await cohortLearner(U.emeka, {
    occupation: 'Undergraduate',
    instalments: [{ due: days(-40), paidAt: days(-39) }, { due: days(-10) }, { due: days(20) }],
  });

  async function selfPaced(user, startedDaysAgo) {
    const enrollment = await M.ProgrammeEnrollment.create({
      userId: user._id,
      programmeId: aiFoundations._id,
      track: 'self_paced',
      status: 'active',
      startLevelId: lvl1._id,
      currentLevelId: lvl1._id,
      totalPrice: 60000,
      amountPaid: 60000,
      instalments: [{ number: 1, amount: 60000, dueDate: days(-startedDaysAgo), paidAt: days(-startedDaysAgo) }],
      activatedAt: days(-startedDaysAgo),
      accessExpiresAt: days(365 - startedDaysAgo),
    });
    const payment = await M.Payment.create({
      userId: user._id,
      type: 'programme',
      programmeId: aiFoundations._id,
      programmeEnrollmentId: enrollment._id,
      purpose: 'instalment',
      instalmentNumber: 1,
      description: 'AI Foundations, self-paced, 12 months',
      reference: reference(),
      amount: 60000,
      status: 'success',
      paidAt: days(-startedDaysAgo),
      appliedAt: days(-startedDaysAgo),
    });
    enrollment.instalments[0].paymentId = payment._id;
    await enrollment.save();
    return enrollment;
  }
  const kemiPlace = await selfPaced(U.kemi, 30);
  const ibrahimPlace = await selfPaced(U.ibrahim, 20);

  // Applicants for February: under review, offered and unpaid, waitlisted
  await M.Application.create({
    userId: U.bisi._id,
    programmeId: aiFoundations._id,
    cohortId: openCohort._id,
    status: 'under_review',
    answers: { location: 'Ibadan', education: 'HND', occupation: 'Teacher', programmingExperience: 'beginner', motivation: 'I want to teach coding at my school.', howHeard: 'A friend' },
    placement: { takenAt: days(-2), skipped: false, verdicts: [{ skillId: skPython._id, skillName: 'Python basics', levelId: lvl1._id, correct: 2, total: 2, percentage: 100, passed: true }], recommendedLevelId: lvl2._id },
    submittedAt: days(-3),
  });
  const yusufApplication = await M.Application.create({
    userId: U.yusuf._id,
    programmeId: aiFoundations._id,
    cohortId: openCohort._id,
    status: 'admitted',
    answers: { location: 'Abuja', education: 'BSc', occupation: 'Banker', programmingExperience: 'none', motivation: 'Moving into data analysis.', howHeard: 'LinkedIn' },
    placement: { takenAt: days(-6), skipped: true, verdicts: [], recommendedLevelId: lvl1._id },
    startLevelId: lvl1._id,
    offerExpiresAt: days(10),
    decidedBy: U.ngozi._id,
    decidedAt: days(-4),
    messageToApplicant: 'Welcome aboard. We look forward to meeting you in February.',
    submittedAt: days(-7),
  });
  const yusufPlace = await M.ProgrammeEnrollment.create({
    userId: U.yusuf._id,
    programmeId: aiFoundations._id,
    track: 'cohort',
    cohortId: openCohort._id,
    applicationId: yusufApplication._id,
    status: 'awaiting_payment',
    startLevelId: lvl1._id,
    totalPrice: 150000,
    instalments: [
      { number: 1, amount: 50000, dueDate: days(10) },
      { number: 2, amount: 50000, dueDate: utcDate(2027, 3, 1) },
      { number: 3, amount: 50000, dueDate: utcDate(2027, 4, 1) },
    ],
  });
  yusufApplication.programmeEnrollmentId = yusufPlace._id;
  await yusufApplication.save();
  await M.Application.create({
    userId: U.zainab._id,
    programmeId: aiFoundations._id,
    cohortId: openCohort._id,
    status: 'waitlisted',
    answers: { location: 'Kano', education: 'SSCE', occupation: 'Student', programmingExperience: 'none', motivation: 'I love technology.', howHeard: 'Twitter' },
    placement: { takenAt: days(-9), skipped: true, verdicts: [], recommendedLevelId: lvl1._id },
    decidedBy: U.ngozi._id,
    decidedAt: days(-5),
    submittedAt: days(-10),
  });

  // Course enrollments
  const pyLessons = python.lessons.map((lesson) => lesson._id);
  const progress = (count) => Math.round((count / pyLessons.length) * 100);
  const pyEnrol = (user, place, count) =>
    M.Enrollment.create({
      userId: user._id,
      courseId: python.course._id,
      completedLessons: pyLessons.slice(0, count),
      status: 'ACTIVE',
      enrolledAt: place.activatedAt,
      progressPercentage: progress(count),
      source: 'programme',
      programmeEnrollmentId: place._id,
    });
  await pyEnrol(U.chidi, chidiPlace, 6);
  await pyEnrol(U.fatima, fatimaPlace, 4);
  await pyEnrol(U.emeka, emekaPlace, 2);
  await pyEnrol(U.kemi, kemiPlace, 9);
  await pyEnrol(U.ibrahim, ibrahimPlace, 8);
  await M.Enrollment.create({ userId: U.chidi._id, courseId: aiForEveryone.course._id, status: 'ACTIVE', enrolledAt: days(-20), source: 'free' });

  const toluPayment = await M.Payment.create({
    userId: U.tolu._id,
    type: 'course',
    courseId: prompts.course._id,
    description: 'Prompt Engineering Essentials',
    reference: reference(),
    amount: 15000,
    status: 'success',
    paidAt: days(-12),
    appliedAt: days(-12),
  });
  await M.Enrollment.create({
    userId: U.tolu._id,
    courseId: prompts.course._id,
    completedLessons: [prompts.lessons[0]._id],
    status: 'ACTIVE',
    enrolledAt: toluPayment.paidAt,
    progressPercentage: Math.round((1 / prompts.lessons.length) * 100),
    source: 'purchase',
  });

  // ------------------------------------------------------------ Attempts, submissions, peer projects
  const q = quiz.questions;
  async function quizAttempt(user, values, startedDaysAgo) {
    const answers = [
      { questionId: q[0]._id, value: values[0], autoPoints: values[0] === 'b' ? 1 : 0, correct: values[0] === 'b' },
      { questionId: q[1]._id, value: values[1], autoPoints: values[1].length === 3 && !values[1].includes('c') ? 1 : 0.33, correct: values[1].length === 3 && !values[1].includes('c') },
      { questionId: q[2]._id, value: values[2], autoPoints: values[2] === 'true' ? 1 : 0, correct: values[2] === 'true' },
      { questionId: q[3]._id, value: values[3], autoPoints: values[3] === 'print' ? 1 : 0, correct: values[3] === 'print' },
    ];
    const score = Math.round(answers.reduce((sum, answer) => sum + answer.autoPoints, 0) * 100) / 100;
    const percent = Math.round((score / 4) * 100);
    await M.ActivityAttempt.create({
      activityId: quiz._id,
      courseId: python.course._id,
      userId: user._id,
      attemptNumber: 1,
      status: 'graded',
      startedAt: days(-startedDaysAgo),
      submittedAt: new Date(days(-startedDaysAgo).getTime() + 6 * MINUTE),
      questionOrder: q.map((item) => item._id),
      answers,
      score,
      maxScore: 4,
      percent,
      passed: percent >= 60,
      released: true,
    });
  }
  await quizAttempt(U.chidi, ['b', ['a', 'b', 'd'], 'true', 'print'], 19);
  await quizAttempt(U.fatima, ['b', ['a', 'b', 'c'], 'true', 'print'], 18);
  await quizAttempt(U.emeka, ['a', ['a', 'b', 'c'], 'true', 'pint'], 17);

  const t = timedTest.questions;
  await M.ActivityAttempt.create({
    activityId: timedTest._id,
    courseId: python.course._id,
    userId: U.chidi._id,
    attemptNumber: 1,
    status: 'submitted',
    startedAt: new Date(now.getTime() - 26 * 60 * MINUTE),
    deadlineAt: new Date(now.getTime() - 16 * 60 * MINUTE),
    submittedAt: new Date(now.getTime() - 18 * 60 * MINUTE),
    questionOrder: t.map((item) => item._id),
    answers: [
      { questionId: t[0]._id, value: 'a', autoPoints: 1, correct: true },
      { questionId: t[1]._id, value: 'A loop lets you repeat the same code many times.', autoPoints: 2, correct: true },
      { questionId: t[2]._id, value: 'A list keeps items in order, like a queue of names. A dictionary pairs keys with values, like a phone book: you look up a name and get a number.', autoPoints: null },
    ],
    score: 3,
    maxScore: 8,
    percent: 38,
    needsMarking: true,
    passed: null,
    released: false,
  });

  const assignmentDue = dueAt(cohortStart, 2);
  const rubricIds = assignment.rubric.map((criterion) => criterion._id);
  await M.Submission.create({
    activityId: assignment._id,
    courseId: python.course._id,
    userId: U.chidi._id,
    cohortId: running._id,
    status: 'graded',
    current: { version: 1, files: [{ url: PDF, name: 'converter.pdf', format: 'pdf', sizeBytes: 13264 }], text: 'My program asks for a number and which way to convert, then uses the two formulas.', submittedAt: new Date(assignmentDue.getTime() - 2 * DAY) },
    dueAt: assignmentDue,
    grade: {
      rubricScores: [
        { criterionId: rubricIds[0], points: 10, comment: 'Both directions work, including negative numbers.' },
        { criterionId: rubricIds[1], points: 4, comment: 'Good names. The two print lines could share a function.' },
        { criterionId: rubricIds[2], points: 3, comment: 'Clear, but say why the formula works.' },
      ],
      rawPoints: 17,
      penaltyPercent: 0,
      finalPoints: 17,
      maxPoints: 20,
      percent: 85,
      passed: true,
      feedback: 'Strong start, Chidi. Next time, wrap the conversion in a function.',
      gradedBy: U.tunde._id,
      gradedAt: days(-9),
      released: true,
      releasedAt: days(-9),
    },
  });
  await M.Submission.create({
    activityId: assignment._id,
    courseId: python.course._id,
    userId: U.fatima._id,
    cohortId: running._id,
    status: 'submitted',
    current: {
      version: 1,
      files: [{ url: PDF, name: 'fatima-converter.pdf', format: 'pdf', sizeBytes: 13264 }],
      text: md('```python', 'c = float(input("C: "))', 'print(c * 9 / 5 + 32)', '```', '', 'It only goes one way for now.'),
      submittedAt: new Date(assignmentDue.getTime() + 2 * DAY - 3 * 60 * MINUTE),
      isLate: true,
      lateDays: 2,
    },
    dueAt: assignmentDue,
  });

  const codingDue = dueAt(cohortStart, 3);
  await M.Submission.create({
    activityId: coding._id,
    courseId: python.course._id,
    userId: U.chidi._id,
    cohortId: running._id,
    status: 'submitted',
    current: { version: 1, links: [{ url: 'https://github.com/example/exam-scores', label: 'GitHub repository' }], submittedAt: new Date(codingDue.getTime() - DAY) },
    dueAt: codingDue,
  });
  await M.Submission.create({
    activityId: coding._id,
    courseId: python.course._id,
    userId: U.fatima._id,
    cohortId: running._id,
    status: 'submitted',
    current: { version: 1, text: md('```python', 'scores = [72, 45, 90, 61, 88]', 'print(sum(scores) / len(scores))', 'print(len([s for s in scores if s >= 50]))', '```'), submittedAt: new Date(codingDue.getTime() - 5 * 60 * MINUTE) },
    dueAt: codingDue,
  });

  for (const [user, repo] of [[U.kemi, 'kemi-quiz-game'], [U.ibrahim, 'quizzy']]) {
    await M.Submission.create({
      activityId: project._id,
      courseId: python.course._id,
      userId: user._id,
      reviewMode: 'peer',
      status: 'submitted',
      current: { version: 1, links: [{ url: `https://github.com/example/${repo}`, label: 'GitHub repository' }], files: [{ url: PDF, name: 'README.pdf', format: 'pdf', sizeBytes: 13264 }], submittedAt: days(-2) },
    });
  }

  // ------------------------------------------------------------ Classes and attendance
  const at = (dayOffset, hour, minute = 0) => {
    const date = new Date(now.getTime() + dayOffset * DAY);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour - 1, minute));
  };
  const session = (title, startsAt, minutes, extra = {}) =>
    M.ClassSession.create({
      cohortId: running._id,
      programmeId: aiFoundations._id,
      courseId: python.course._id,
      title,
      startsAt,
      endsAt: new Date(startsAt.getTime() + minutes * MINUTE),
      mode: 'online',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      instructors: [U.tunde._id],
      createdBy: U.tunde._id,
      ...extra,
    });
  const week1 = await session('Week 1 live class: setting up Python', new Date(cohortStart.getTime() + 1 * DAY + 17 * 60 * MINUTE), 90, { recordingUrl: 'https://www.youtube.com/watch?v=rfscVS0vtbw' });
  const week2 = await session('Week 2 live class: loops', new Date(cohortStart.getTime() + 8 * DAY + 17 * 60 * MINUTE), 90);
  await session('Week 3 lab day', new Date(cohortStart.getTime() + 15 * DAY + 9 * 60 * MINUTE), 180, {
    mode: 'physical',
    meetingUrl: '',
    venue: 'AI-BBI Lab, Lekki',
    status: 'cancelled',
    cancelReason: 'Power outage at the lab. Moved online next week.',
  });
  await session('Happening now: functions Q and A', new Date(now.getTime() - 10 * MINUTE), 90);
  await session('Week 5 live class: files and projects', at(3, 18), 90);
  await session('Week 6 live class: project clinic', at(10, 18), 90);

  const mark = (sessionDoc, user, status) =>
    M.AttendanceRecord.create({ sessionId: sessionDoc._id, cohortId: running._id, userId: user._id, status, method: 'register', markedBy: U.tunde._id });
  await mark(week1, U.chidi, 'present');
  await mark(week1, U.fatima, 'present');
  await mark(week1, U.emeka, 'late');
  await mark(week2, U.chidi, 'present');
  await mark(week2, U.fatima, 'excused');
  await mark(week2, U.emeka, 'absent');

  // ------------------------------------------------------------ Announcements
  await M.Announcement.create({
    title: 'Welcome to Python for AI',
    body: md('Welcome, everyone.', '', 'Each week has a short video, a reading and an exercise. Live classes are on Tuesdays at 6 pm.', '', 'Ask questions in the discussion. No question is too small.'),
    scope: 'course',
    courseId: python.course._id,
    programmeId: aiFoundations._id,
    audienceLabel: 'Python for AI',
    authorId: U.tunde._id,
    pinned: true,
    recipientsCount: 5,
    createdAt: days(-21),
  });
  await M.Announcement.create({
    title: 'Lab day cancelled, moving online',
    body: 'The week 3 lab day was cancelled because of a power outage at the lab. We will cover the same material online next week.',
    scope: 'cohort',
    cohortId: running._id,
    programmeId: aiFoundations._id,
    audienceLabel: `${running.name} cohort`,
    authorId: U.ngozi._id,
    recipientsCount: 3,
    createdAt: days(-8),
  });

  // ------------------------------------------------------------ Discussions
  async function thread(fields, replies = []) {
    const created = await M.DiscussionThread.create({ lastActivityAt: fields.createdAt || now, ...fields, replyCount: replies.length });
    const saved = [];
    for (const [index, reply] of replies.entries()) {
      saved.push(await M.DiscussionReply.create({ threadId: created._id, createdAt: new Date((fields.createdAt || now).getTime() + (index + 1) * 60 * MINUTE), ...reply }));
    }
    if (saved.length) {
      created.lastActivityAt = saved[saved.length - 1].createdAt;
      await created.save();
    }
    return { thread: created, replies: saved };
  }

  const loopQuestion = await thread(
    {
      space: 'course',
      courseId: python.course._id,
      lessonId: python.sections[1].lessons[0]._id,
      kind: 'question',
      title: 'Why does my loop print the last item twice?',
      body: md('This prints "Wed" twice. What am I missing?', '', '```python', 'days = ["Mon", "Tue", "Wed"]', 'for day in days:', '    print(day)', 'print(day)', '```'),
      authorId: U.fatima._id,
      createdAt: days(-6),
    },
    [
      { authorId: U.chidi._id, body: 'The last `print(day)` is outside the loop, so it runs once more after the loop ends.', helpfulBy: [U.fatima._id], helpfulCount: 1 },
      { authorId: U.tunde._id, staffLabel: 'Instructor', body: 'Chidi is right. After a loop finishes, `day` still holds the last value. Delete the final line and it prints each day once.', helpfulBy: [U.fatima._id, U.emeka._id], helpfulCount: 2 },
    ]
  );
  loopQuestion.thread.acceptedReplyId = loopQuestion.replies[1]._id;
  await loopQuestion.thread.save();

  const showcase = await thread(
    {
      space: 'course',
      courseId: python.course._id,
      kind: 'discussion',
      title: 'Share your temperature converter',
      body: 'Mine handles Kelvin too. Post yours and say one thing you would improve.',
      authorId: U.kemi._id,
      createdAt: days(-4),
    },
    [
      { authorId: U.ibrahim._id, body: 'Nice. Mine only does Celsius to Fahrenheit for now.' },
      { authorId: U.ibrahim._id, body: 'By the way, anyone selling a used laptop? DM me.' },
    ]
  );

  await thread({
    space: 'cohort',
    cohortId: running._id,
    kind: 'question',
    title: 'Is the score analysis assignment individual or in pairs?',
    body: 'I missed the class where this was explained.',
    authorId: U.emeka._id,
    createdAt: days(-1),
  });

  await M.DiscussionReport.create({
    threadId: showcase.thread._id,
    replyId: showcase.replies[1]._id,
    courseId: python.course._id,
    reporterId: U.fatima._id,
    reason: 'off_topic',
    note: 'Selling things in the course discussion.',
  });

  // ------------------------------------------------------------ A few notifications
  await M.Notification.insertMany([
    { userId: U.chidi._id, type: 'grade_released', category: 'grades', title: 'Your work on Temperature converter has been graded', body: 'You scored 17 out of 20 (85%).', link: `/activities/${assignment._id}`, createdAt: days(-9) },
    { userId: U.fatima._id, type: 'forum_reply', category: 'discussion', title: 'Tunde Bakare replied: Why does my loop print the last item twice?', body: 'Chidi is right. After a loop finishes...', link: `/discussions/${loopQuestion.thread._id}#reply-${loopQuestion.replies[1]._id}`, createdAt: days(-6) },
    { userId: U.emeka._id, type: 'payment_due', category: 'payments', title: 'Your payment for AI Foundations is overdue', body: 'Part 2 of 3, NGN 50,000, was due 10 days ago.', link: '/my-programmes', createdAt: days(-9) },
    { userId: U.ngozi._id, type: 'post_reported', category: 'discussion', title: 'A post was reported: Share your temperature converter', body: 'Off topic', link: '/admin/reports', createdAt: days(-1) },
  ]);

  // ------------------------------------------------------------ Done
  await app.close();
  const line = (email, who, notes) => console.log(`  ${email.padEnd(24)} ${who.padEnd(24)} ${notes}`);
  console.log('');
  console.log('Test accounts (sign in with these emails):');
  line(founderEmail, 'You, super admin', 'Everything');
  line('admin@aibbi.test', 'Grace Okafor, admin', 'People, payments, settings');
  line('ngozi@aibbi.test', 'Ngozi Eze, coordinator', 'AI Foundations, both robotics and AI cohorts');
  line('tunde@aibbi.test', 'Tunde Bakare, instructor', 'Python, Pandas, ML, Prompt Engineering, AI for Everyone');
  line('amaka@aibbi.test', 'Amaka Nwosu, instructor', 'Arduino from Zero');
  line('chidi@aibbi.test', 'Chidi, cohort learner', 'Top of the class. Timed test waiting for marking');
  line('fatima@aibbi.test', 'Fatima, cohort learner', 'Late assignment waiting. Part 2 due in 2 days');
  line('emeka@aibbi.test', 'Emeka, cohort learner', 'Missed work, at risk, part 2 overdue 10 days');
  line('kemi@aibbi.test', 'Kemi, self-paced', 'Project handed in, ready for peer review');
  line('ibrahim@aibbi.test', 'Ibrahim, self-paced', 'Project handed in. One reply reported');
  line('bisi@aibbi.test', 'Bisi, applicant', 'February cohort, under review');
  line('yusuf@aibbi.test', 'Yusuf, applicant', 'Offered a place, payment due in 10 days');
  line('zainab@aibbi.test', 'Zainab, applicant', 'Waiting list');
  line('tolu@aibbi.test', 'Tolu', 'Bought Prompt Engineering Essentials');
  line('ada@aibbi.test', 'Ada, brand new', 'Nothing yet, goes through onboarding');
  console.log('');
  console.log(`Running cohort: ${running.name}, started ${cohortStart.toDateString()} (today is in week 4).`);
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});