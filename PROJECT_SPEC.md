# Personal Fitness Management Application — Master Development Prompt

## Your role

Act as a senior full-stack software engineer, UI/UX designer, database architect, application security specialist and software testing engineer.

Your objective is to build a complete, premium personal fitness management application that combines the best functionality of Apple Health, MyFitnessPal, Hevy, Cronometer and bodybuilding meal planning applications.

This is a private application for my personal use, but it should be built to a professional standard and remain easy to expand in the future.

The application name has not been decided. Make the name, logo and branding configurable from a central configuration file.

## 1. Development instructions

Before beginning development:

- Inspect the existing project directory.
- Identify the best architecture and compatible dependencies.
- Create a comprehensive development roadmap.
- Design the database schema.
- Identify external APIs and services.
- Explain any technical limitations.
- Ask me essential questions before making significant decisions that have not already been specified.

Throughout development:

- Work through the application in structured phases.
- Ask questions whenever an important design or functionality decision requires my input.
- Maintain a DEVELOPMENT.md file documenting progress.
- Maintain a TODO.md file documenting outstanding features and known issues.
- Test each major feature before moving forward.
- Fix errors rather than ignoring them.
- Avoid non-functional placeholder buttons.
- Do not unnecessarily rebuild existing working functionality.
- Keep the code modular, maintainable and extensible.
- Do not introduce paid services without my permission.
- Continue implementation beyond the initial planning stage.

The finished product must be a functional application, not simply a visual mock-up.

## 2. Technology stack

Use the following technologies where appropriate:

- Next.js with TypeScript
- React
- Tailwind CSS
- shadcn/ui
- Supabase
- PostgreSQL
- Recharts
- Lucide icons
- IndexedDB
- Progressive Web App technology
- Open Food Facts API
- USDA FoodData Central API
- A suitable open-source barcode scanning library
- A suitable PDF generation library
- Vitest
- Playwright

Prefer free, open-source and actively maintained technologies.

Use Vercel or another suitable free hosting provider if its current terms and limitations accommodate the application.

Verify dependency compatibility and current service limitations before implementation.

Provide a local development option.

Do not require paid AI APIs for any core functionality.

## 3. Design and appearance

Create a premium Apple Health–inspired interface without directly copying Apple's branding or proprietary assets.

The design should feel modern, minimalistic, clean and professional.

### Design requirements

- Rounded cards
- Generous spacing
- Modern typography
- Soft shadows
- Subtle animations
- Interactive progress rings
- Colour-coded fitness metrics
- Smooth page transitions
- Clean data visualisations
- Responsive charts
- Automatic light and dark modes
- Manual appearance overrides
- Accessible font sizes and contrast
- Loading skeletons
- Clear success and error feedback
- Helpful empty states
- Consistent iconography

### Colour system

Use a restrained colour palette, with different accent colours identifying different categories:

- Nutrition: orange
- Protein: blue
- Carbohydrates: yellow
- Fats: purple
- Training: blue
- Steps: green
- Cardio: red or orange
- Body progress: purple
- Medication diary: discreet neutral teal

Maintain visual consistency throughout the application.

### Device compatibility

The application must work on:

- iPhone
- Android
- Desktop computers
- Laptops
- Tablets

Use a mobile-first responsive design.

Create an installable Progressive Web App that can be added to an iPhone home screen.

Use bottom navigation on mobile and a collapsible sidebar on desktop.

## 4. Regional settings

Default to Australian settings:

- Australian English
- Australian dollars
- Australia/Sydney timezone
- DD/MM/YYYY date format
- Monday-to-Sunday calendar weeks
- Kilograms
- Grams
- Millilitres
- Centimetres
- Kilometres
- Calories in kcal, with optional kilojoule display

Allow preferences to be changed in settings.

Handle Australian daylight saving time correctly.

## 5. Application navigation

Create the following main pages:

1. Dashboard
2. Nutrition
3. Meal Planner
4. Recipe Library
5. Shopping List
6. Training
7. Exercise Library
8. Cardio
9. Steps
10. Body Progress
11. Progress Photos
12. Injection Diary
13. Calendar
14. Analytics
15. Goals and Calculators
16. Coach Reports
17. Settings

Group related pages into navigation categories so the application does not feel cluttered.

## 6. Main dashboard

Create a personalised dashboard that provides an immediate overview of my daily and weekly fitness progress.

Display:

- Current date
- Daily calorie target
- Calories consumed
- Calories remaining
- Protein consumed and remaining
- Carbohydrates consumed and remaining
- Fats consumed and remaining
- Daily step count
- Step goal completion
- Daily cardio duration
- Today's scheduled workout
- Workout completion status
- Latest body weight
- Seven-day average body weight
- Body weight changes
- Current fitness goal
- Today's planned meals
- Weekly training completion
- Upcoming private medication reminders, if enabled

Include progress rings, progress bars and compact charts.

Create quick-action buttons for:

- Log food
- Start workout
- Log cardio
- Add steps
- Record body weight
- Upload progress photo
- Record medication entry

Allow dashboard cards to be rearranged, hidden and enabled.

Allow sensitive information to be hidden using a privacy mode.

## 7. Nutrition tracker

Build a comprehensive nutrition tracking system comparable to MyFitnessPal.

### Daily food diary

Organise food entries into:

- Breakfast
- Lunch
- Dinner
- Snacks
- Custom meal categories

For each food entry, record:

- Food name
- Brand
- Serving size
- Quantity consumed
- Calories
- Protein
- Carbohydrates
- Fats
- Fibre
- Optional sugar
- Optional sodium

Allow serving quantities to be entered using grams, millilitres, servings and other supported measurement units.

### Food database

Integrate Open Food Facts and USDA FoodData Central where appropriate.

Prioritise Australian food products and branded supermarket items when available.

Support:

- Search by product name
- Search by brand
- Barcode scanning using the device camera
- Manual barcode entry
- Custom food creation
- Nutrition label entry
- Favourite foods
- Recently logged foods
- Frequently logged foods
- Saved meals
- Custom recipes

Clearly distinguish verified nutritional information, user-entered information and estimates.

Display nutritional data sources.

Never fabricate missing nutritional information.

### Additional functionality

Allow me to:

- Copy meals from previous days.
- Save combinations of foods as meals.
- Duplicate individual food entries.
- Edit previous food entries.
- Adjust quantities.
- Log raw or cooked ingredient weights.
- Log meals directly from the meal planner.
- View remaining daily calorie and macro allowances.
- Review daily, weekly and monthly nutrition history.

Preserve historical nutritional information when the underlying food or recipe is subsequently edited.

## 8. BMR and TDEE calculator

Create an interactive calorie requirements calculator.

Collect the following inputs:

- Age
- Sex used for the calculation
- Height
- Body weight
- Optional estimated body fat percentage
- Activity level
- Training frequency
- Current fitness goal

Use the Mifflin-St Jeor equation as the default BMR calculation.

Optionally support the Katch-McArdle equation when a body fat estimate is provided.

Calculate and display:

- Basal metabolic rate
- Estimated total daily energy expenditure
- Estimated maintenance calories
- User-adjustable calorie deficit or surplus
- Estimated daily protein target
- Estimated daily carbohydrate target
- Estimated daily fat target

Support these goal categories:

- Fat loss
- Maintenance
- Muscle gain
- Body recomposition

Allow me to override every calculated target manually.

Clearly explain that calorie requirements and body weight projections are estimates.

Do not automatically change nutrition targets based on exercise calories, medication entries or weight fluctuations.

Flag potentially unsafe calorie targets rather than encouraging extreme restrictions.

Maintain a dated history of calorie and macronutrient targets.

## 9. Personalised bodybuilding meal planner

This is a major feature of the application.

Build a meal planning engine that generates complete daily and weekly meal plans based on my personal calorie and macronutrient targets.

Prioritise high-protein bodybuilding meals that are practical, enjoyable, affordable and relatively easy to prepare.

### Meal planning preferences

Allow me to configure:

- Daily calorie target
- Daily protein target
- Daily carbohydrate target
- Daily fat target
- Number of meals per day
- Maximum grocery budget
- Preferred ingredients
- Disliked ingredients
- Allergies and intolerances
- Preferred protein sources
- Cooking difficulty
- Maximum cooking time
- Number of servings
- Available ingredients
- Preferred supermarkets
- Meal repetition preferences

### Meal planning modes

Create two primary modes.

**Mode A — Variety**

Generate different meals throughout the week while targeting the same daily calorie and macronutrient goals.

**Mode B — Meal preparation**

Generate repeatable meals suitable for batch cooking and preparing several days of food at once.

Allow me to combine both modes, such as repeating breakfast and lunch while changing dinner each day.

### Meal plan generation

Support:

- Single-day plans
- Three-day plans
- Five-day plans
- Seven-day plans
- Custom date ranges

Allow me to:

- Regenerate an entire meal plan.
- Regenerate individual meals.
- Lock meals I want to keep.
- Replace individual ingredients.
- Adjust serving sizes.
- Change meal times.
- Exclude particular recipes.
- Save favourite meal plans.
- Duplicate previous meal plans.
- Log planned meals into the food diary.

Distinguish planned meals from meals actually consumed.

### Nutritional optimisation engine

Develop a deterministic meal planning algorithm that works without a paid generative AI API.

The algorithm should:

1. Read the user's calorie and macro targets.
2. Filter recipes according to preferences and allergies.
3. Select compatible recipes.
4. Adjust ingredient portions and serving sizes.
5. Calculate total daily nutritional values.
6. Optimise the plan to minimise deviations from the targets.
7. Respect realistic ingredient quantities and serving sizes.
8. Return the meal plan with actual calculated totals.

Allow protein and calorie accuracy to be prioritised.

Aim for close target matching without falsely claiming exact results.

If targets are mathematically inconsistent or impossible with the selected recipes, explain the discrepancy and offer the closest valid plan.

Use a suitable optimisation algorithm or maintained open-source optimisation library.

## 10. Recipe library

Create an expandable library of at least 50 starter recipes with documented nutritional values.

Prioritise bodybuilding-friendly meals.

Include categories such as:

- High-protein breakfasts
- Chicken meals
- Beef meals
- Turkey meals
- Seafood meals
- High-protein vegetarian meals
- Pasta
- Rice bowls
- Wraps
- Burgers
- High-protein desserts
- Protein shakes
- Low-calorie snacks
- Meal preparation recipes

Example recipes include:

- Protein overnight oats
- High-protein pancakes
- Greek yoghurt bowls
- Chicken and rice bowls
- Lean beef burrito bowls
- High-protein chicken pasta
- Steak and potatoes
- Turkey burgers
- Chicken wraps
- Protein French toast
- High-protein cheesecake
- Homemade protein smoothies

Each recipe must contain:

- Recipe title
- Description
- Ingredient list
- Exact ingredient quantities
- Number of servings
- Calories per serving
- Protein per serving
- Carbohydrates per serving
- Fats per serving
- Fibre per serving
- Preparation time
- Cooking time
- Cooking instructions
- Equipment required
- Storage instructions
- Reheating instructions
- Optional ingredient substitutions
- Estimated cost per serving
- Raw or cooked weight information

Calculate nutritional values from documented ingredient data.

Automatically update nutrition when ingredient quantities change.

Allow me to create, edit, delete, favourite, search and filter recipes.

Do not use copyrighted recipe photographs or instructions without appropriate permission.

## 11. Australian grocery shopping and cost estimator

Create an intelligent shopping list and grocery budgeting system.

Prioritise the following Australian supermarkets:

- Coles
- Woolworths
- Aldi

### Shopping list functionality

Automatically generate shopping lists from selected meal plans.

Combine repeated ingredients and calculate the total required quantity.

For example, if several recipes require chicken breast, consolidate them into one shopping list entry.

Organise ingredients into categories:

- Meat and poultry
- Seafood
- Dairy
- Fruit and vegetables
- Grains and carbohydrates
- Frozen foods
- Pantry items
- Supplements and protein products
- Other

Allow me to:

- Tick off purchased items.
- Add custom items.
- Remove ingredients I already own.
- Adjust quantities.
- Select a preferred supermarket.
- Save shopping lists.
- Export or print shopping lists.
- Open supermarket product search pages.

### Grocery cost estimator

Display:

- Estimated cost per ingredient
- Estimated recipe cost
- Estimated cost per serving
- Estimated daily food cost
- Estimated weekly grocery cost
- Estimated monthly grocery cost
- Supermarket comparisons where reliable data is available

Maintain a configurable Australian grocery price database.

Record product size, pack size, price, supermarket, unit price, source and date last updated.

Distinguish the cost of ingredients actually consumed from the cost of purchasing complete supermarket packages.

Allow manual price updates and saved supermarket preferences.

Investigate permitted, reliable and free supermarket pricing sources.

Do not implement unauthorised scraping, bypass access restrictions or pretend that live supermarket pricing is available.

If reliable live prices are unavailable, use clearly labelled editable price estimates.

Include a budget-friendly meal planning option that prioritises lower-cost ingredients while respecting calorie and macro targets.

## 12. Weekly training planner

Build a complete workout programming and logging system comparable to Hevy.

Allow me to create multiple training programmes.

Support:

- Push, pull, legs
- Upper and lower
- Full body
- Bro split
- Custom training splits

Provide a weekly calendar where workouts can be assigned to individual days.

Allow:

- Adding exercises
- Removing exercises
- Reordering exercises
- Duplicating workouts
- Moving workouts to different days
- Scheduling rest days
- Saving workout templates
- Creating alternative training programmes

Include an active programme selection.

Editing a programme must not alter completed historical workouts.

## 13. Exercise library

Create a searchable exercise library covering major muscle groups.

Include exercises for:

- Chest
- Back
- Shoulders
- Biceps
- Triceps
- Forearms
- Quadriceps
- Hamstrings
- Glutes
- Calves
- Abdominals
- Other relevant muscle groups

Support equipment categories such as:

- Barbell
- Dumbbell
- Cable
- Machine
- Smith machine
- Bodyweight
- Resistance band
- Other equipment

Each exercise must include:

- Exercise name
- Primary muscle groups
- Secondary muscle groups
- Equipment category
- Muscle group diagram
- Exercise tracking type

Create original SVG anatomical diagrams highlighting the relevant muscle groups using colour.

Do not require paid exercise demonstration libraries or videos.

Allow custom exercises and editing of exercise information.

## 14. Workout logging

Create a dedicated live workout interface.

For each exercise, allow recording of:

- Sets
- Repetitions
- Weight in kilograms
- Warm-up sets
- Working sets
- Reps in reserve
- Optional RPE
- Rest duration
- Notes

Support:

- Standard sets
- Supersets
- Drop sets
- Bodyweight exercises
- Weighted bodyweight exercises
- Assisted exercises
- Timed exercises

During a workout, display the weight and repetitions recorded in the previous comparable session.

Include:

- Rest timer
- Workout duration
- Completed set indicators
- Exercise completion indicators
- Previous workout comparison
- Personal record notifications
- Quick weight adjustments
- Automatic draft saving

The workout must remain saved if the browser closes or the application is interrupted.

Allow me to resume an unfinished workout.

Create a workout summary showing the exercises performed, total sets, repetitions, appropriate training volume and session duration.

## 15. Progressive overload tracking

Automatically analyse historical training performance.

For each exercise, display:

- Weight progression
- Repetition progression
- Previous session performance
- Best recorded performance
- Historical training volume
- Estimated one-repetition maximum
- Personal records

Include interactive graphs with selectable date ranges.

Where appropriate, calculate training volume as weight multiplied by repetitions across completed working sets.

Handle assisted, bodyweight and timed exercises separately.

Do not combine incompatible exercise variations.

Create weekly training analytics showing:

- Total workouts
- Total working sets
- Sets per muscle group
- Training frequency
- Training duration
- Exercise progression
- Workout completion percentage

Display factual progression and potential stagnation based on historical data without automatically prescribing excessive training loads.

## 16. Cardio tracker

Build a dedicated cardiovascular activity tracking system.

Support:

- Incline treadmill walking
- Running
- Outdoor walking
- Cycling
- Stair climber
- Rowing
- Swimming
- Elliptical
- Custom cardio activities

Allow recording of:

- Activity type
- Date
- Duration
- Distance
- Speed
- Incline percentage
- Machine resistance level
- Optional heart rate
- Estimated calories burned
- Intensity
- Notes

Allow daily and weekly cardio goals.

Create historical graphs displaying cardio duration, frequency and distance.

Clearly distinguish estimated exercise calories from measured values.

Do not automatically deduct exercise calories from my nutritional intake targets unless I explicitly enable that setting.

## 17. Daily step tracker

Create a daily step tracking system.

Include:

- Manual step entry
- Custom daily step goal
- Daily step progress ring
- Daily step history
- Weekly averages
- Monthly averages
- Goal completion percentages
- Historical graphs

Allow multiple step goals over time without changing historical records.

Avoid duplicate counts when importing data from multiple devices.

## 18. Apple Health integration

Implement Apple Health compatibility where technically possible.

The initial web application must support:

- Manual data entry
- Apple Health XML or ZIP export imports
- Selective import of relevant fitness data
- Step counts
- Workout records
- Body weight records
- Relevant cardio records

Include an import preview and allow users to confirm imported records.

Prevent duplicate records when importing the same file multiple times.

Handle overlapping iPhone and Apple Watch activity sources to avoid double counting.

Do not store unrelated Apple Health information.

A standard browser does not have direct access to Apple's HealthKit framework.

Do not pretend automatic Apple Health synchronisation is supported by the website.

Design the application so that a native iOS companion application could be added in the future to enable permission-based HealthKit synchronisation.

Document the technical requirements and potential costs of that future integration.

## 19. Body composition and progress tracking

Allow me to record:

- Body weight
- Body fat percentage
- Waist circumference
- Chest circumference
- Shoulder circumference
- Upper arm measurements
- Forearm measurements
- Hip circumference
- Thigh measurements
- Calf measurements

Allow left and right measurements where relevant.

Display:

- Latest measurements
- Historical measurements
- Seven-day average body weight
- Weekly body weight changes
- Monthly body weight changes
- Progress towards custom goals
- Estimated lean body mass, where applicable
- Estimated fat mass, where applicable

Clearly identify estimated body fat and body composition figures.

Create interactive graphs with multiple date ranges.

Do not interpolate missing measurements in a misleading way.

## 20. Progress photo library

Create a private progress photo library.

Support:

- Front photos
- Side photos
- Back photos
- Custom photo categories
- Date-based organisation
- Optional notes
- Associated body weight
- Associated recorded body fat percentage

Include:

- Side-by-side photo comparison
- Adjustable comparison dates
- Before-and-after comparisons
- Photo timeline
- Image compression
- Secure upload
- Photo deletion
- Photo export

Remove unnecessary image metadata, including GPS location.

Store progress photos in private storage with properly authenticated access.

Never make progress photos publicly accessible by default.

## 21. Testosterone injection diary

Build a discreet, private medication diary for recording testosterone injections according to a clinician-approved schedule entered by the user.

The purpose is accurate recordkeeping and reminders, not recommending medication doses or protocols.

### Medication records

Allow recording of:

- Medication name
- Scheduled date
- Scheduled time
- Actual administration date
- Actual administration time
- Recorded dose in milligrams
- Recorded volume in millilitres
- Product concentration as stated on the medication label
- User-recorded injection site
- Notes

Include status options:

- Scheduled
- Completed
- Missed
- Skipped
- Rescheduled

### Calendar and history

Display:

- Weekly calendar
- Monthly calendar
- Upcoming scheduled entries
- Completed entries
- Historical entries
- Weekly total recorded milligrams
- Weekly total recorded millilitres
- Injection site history

Calculate weekly totals from actual completed records only.

Keep scheduled records separate from completed records.

Use consistent units and flag potentially inconsistent entries for review.

### Reminders and privacy

Allow user-configurable reminders for an existing clinician-approved schedule.

Support in-app reminders, available web notifications and calendar export.

Document notification limitations on iOS and other devices.

Use discreet notification wording.

Allow the medication diary and related events to be hidden from the main dashboard.

Exclude medication records from coach reports by default.

Do not generate medication protocols, recommended doses, cycle plans, missed-dose instructions or automated dose adjustments.

## 22. Unified fitness calendar

Create a central calendar containing:

- Scheduled workouts
- Completed workouts
- Rest days
- Planned meals
- Cardio sessions
- Body measurements
- Progress photo check-ins
- Private medication diary events

Support:

- Daily view
- Weekly view
- Monthly view
- Category filters
- Colour-coded events
- Event editing
- Calendar export

Allow sensitive categories to be hidden.

## 23. Fitness analytics

Create a dedicated analytics dashboard.

Support selectable time periods:

- Seven days
- Fourteen days
- Thirty days
- Ninety days
- Six months
- One year
- All time
- Custom date range

Display historical graphs for:

- Body weight
- Average body weight
- Body fat
- Calorie intake
- Protein intake
- Carbohydrate intake
- Fat intake
- Step count
- Cardio duration
- Workout frequency
- Workout duration
- Training volume
- Exercise progression
- Weekly working sets
- Body measurements
- Goal completion

Create a weekly check-in summary comparing the current week with the previous week.

Clearly distinguish missing data from zero values.

Avoid making unsupported claims about causal relationships between recorded variables.

## 24. Coach reports

Create a dedicated report generation system that allows me to share my fitness progress with a personal trainer or coach.

Support weekly, fortnightly, monthly and custom reporting periods.

Allow reports to include:

- Body weight history
- Average weekly body weight
- Body weight changes
- Body measurements
- Body fat estimates
- Average calorie intake
- Average macronutrient intake
- Nutrition target adherence
- Workout attendance
- Training frequency
- Exercise performance
- Personal records
- Weekly sets per muscle group
- Average daily steps
- Total cardio duration
- Goal completion
- Personal notes
- Optional progress photos

### PDF reports

Generate professional, visually appealing PDF reports with:

- Configurable application branding
- Reporting date range
- Summary statistics
- Charts and graphs
- Nutrition summary
- Training summary
- Body progress summary
- Optional selected photos
- Notes

Optimise PDFs for printing and digital sharing.

### CSV exports

Allow individual and combined CSV exports for:

- Nutrition
- Workouts
- Exercise sets
- Cardio
- Steps
- Body measurements
- Goals

Ensure CSV files are compatible with Microsoft Excel and Google Sheets.

Prevent CSV formula injection.

Require explicit selection of sensitive information before including it in an export.

Allow me to preview reports before exporting them.

## 25. Goals management

Create an editable goals system.

Allow setting of:

- Current fitness goal
- Daily calorie target
- Daily protein target
- Daily carbohydrate target
- Daily fat target
- Target body weight
- Optional target body fat percentage
- Daily step target
- Weekly cardio target
- Weekly workout frequency
- Custom fitness milestones

Support start dates, optional target dates and progress indicators.

Maintain historical goals so changes do not overwrite previous targets.

Allow goals to be paused, changed or completed.

## 26. Database architecture

Design a scalable relational database with properly defined relationships, indexes and constraints.

Include appropriate tables for:

- User profiles
- User preferences
- Daily nutrition targets
- Foods
- Food portions
- Food diary entries
- Saved meals
- Saved meal ingredients
- Recipes
- Recipe ingredients
- Meal plans
- Meal plan entries
- Shopping lists
- Grocery prices
- Supermarkets
- Exercises
- Muscle groups
- Training programmes
- Workout templates
- Workout sessions
- Workout exercises
- Workout sets
- Cardio sessions
- Daily steps
- Body measurements
- Progress photos
- Medication diary entries
- Medication schedules
- Calendar events
- Goals
- Reports
- Import records
- Notification preferences

Use unique identifiers, timestamps and user-specific ownership.

Include database migrations, indexes, constraints and appropriately validated data types.

Use historical snapshots where necessary to preserve the accuracy of previous records.

## 27. Authentication and privacy

This application will contain private health-related information.

Security and privacy are critical requirements.

Implement:

- Secure authentication
- Invite-only or single-user registration
- Secure password handling through the authentication provider
- Row-level database security
- User-specific access permissions
- Private file storage
- Secure environment variables
- HTTPS
- Input validation
- Rate limiting where appropriate
- Protection against common web vulnerabilities
- Secure session handling
- Account deletion

Do not include:

- Advertising
- Unnecessary tracking
- Public user profiles
- Public progress photos
- Public medication records
- Unauthorised third-party sharing

Do not send personal health information, medication records or progress photos to external AI services without explicit permission.

Do not place sensitive information in application logs, analytics services or public error messages.

Test database and storage permissions thoroughly.

## 28. Offline functionality

Make core functionality available offline where practical.

Prioritise:

- Workout logging
- Manual nutrition logging
- Cardio logging
- Step entry
- Body weight entry

Use an appropriate local storage architecture such as IndexedDB.

Automatically synchronise changes when connectivity returns.

Implement:

- Offline status indicators
- Pending synchronisation indicators
- Duplicate prevention
- Conflict resolution
- Error recovery
- Draft preservation

Minimise locally stored sensitive information and clear appropriate cached data on logout.

Do not claim all functionality is available offline if external APIs or online authentication are required.

## 29. Data backup and portability

Provide:

- Complete JSON backups
- Individual CSV exports
- Backup restoration
- Progress photo exports
- Data import
- Complete account data deletion

Allow me to download my data without depending on a paid service.

Create clear instructions for backing up and restoring the database.

Provide warnings when cloud storage approaches its free-tier limits where usage information is available.

## 30. Performance requirements

Optimise the application for:

- Fast mobile loading
- Smooth navigation
- Efficient database queries
- Responsive workout logging
- Large food databases
- Historical charts
- Image compression
- Limited internet connectivity

Use lazy loading and pagination where appropriate.

Cache public food database requests responsibly and according to API terms.

Avoid unnecessary network requests and excessive dependencies.

## 31. Testing requirements

Write automated tests for:

- Calorie calculations
- Macronutrient calculations
- BMR calculations
- TDEE calculations
- Recipe scaling
- Meal plan optimisation
- Allergy exclusions
- Grocery price calculations
- Shopping list ingredient consolidation
- Workout volume calculations
- Personal records
- Exercise history
- Step tracking
- Weekly medication diary totals
- Calendar boundaries
- Australian daylight saving time
- Apple Health import deduplication
- PDF report generation
- CSV exports
- Offline synchronisation
- Authentication
- Database security
- Private photo storage

Test mobile and desktop layouts.

Test invalid inputs, empty states, network failures and interrupted sessions.

Do not consider a feature complete until its primary functionality has been tested.

## 32. Development phases

### Phase 1 — Foundation

- Project setup
- Architecture
- Database
- Authentication
- Design system
- Navigation
- Responsive application layout

### Phase 2 — Dashboard and nutrition

- Main dashboard
- Goal settings
- BMR and TDEE calculator
- Nutrition tracker
- Food database
- Barcode scanning
- Saved foods and meals

### Phase 3 — Training

- Exercise library
- Muscle group diagrams
- Workout programmes
- Workout logging
- Rest timer
- Progressive overload analytics

### Phase 4 — Activity and body progress

- Cardio tracker
- Step tracker
- Body measurements
- Body weight history
- Progress photos

### Phase 5 — Meal planning

- Recipe library
- Nutritional optimisation engine
- Daily meal plans
- Weekly meal plans
- Batch meal preparation
- Shopping lists
- Australian grocery cost estimates

### Phase 6 — Medication diary and calendar

- Private injection diary
- User-entered schedules
- Historical records
- Weekly totals
- Reminder functionality
- Unified calendar

### Phase 7 — Analytics and reporting

- Advanced fitness analytics
- Weekly check-ins
- Coach reports
- PDF generation
- CSV exports

### Phase 8 — Integrations and offline support

- Apple Health export importer
- Progressive Web App functionality
- Offline logging
- Data synchronisation
- Backup and restoration

### Phase 9 — Final testing and deployment

- Security testing
- Mobile testing
- Desktop testing
- Performance optimisation
- Accessibility testing
- Bug fixes
- Deployment
- Documentation

## 33. Final deliverables

The completed project must include:

- Fully functional source code
- Database schema
- Database migrations
- Starter recipe database
- Exercise database
- Original muscle group diagrams
- Automated tests
- README.md
- DEVELOPMENT.md
- TODO.md
- Environment variable example file
- Deployment instructions
- Database setup instructions
- API configuration instructions
- iPhone installation instructions
- Backup instructions
- User guide
- Documentation of known limitations

Provide beginner-friendly instructions that explain how to run, maintain, update and deploy the application.

## Final instruction

Build this application as though it were a premium commercial fitness platform, while keeping it private, affordable, practical and free to operate wherever reasonably possible.

Prioritise functionality, visual quality, accurate calculations, privacy and ease of use.

Do not oversimplify important features.

Do not invent working integrations.

Do not silently remove requirements.

Ask me questions before and during development whenever my preferences are required.

Begin by inspecting the project directory and presenting your proposed architecture, database structure, development roadmap and any essential remaining questions.

Once the foundation is established, proceed through the development phases systematically, implementing and testing each feature.