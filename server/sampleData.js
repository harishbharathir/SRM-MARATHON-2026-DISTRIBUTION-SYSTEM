function generateSampleParticipants() {
  const firstNames = [
    'Aarav', 'Diya', 'Karthik', 'Priya', 'Rohan', 'Sneha', 'Vikram', 'Ananya',
    'Siddharth', 'Meera', 'Arjun', 'Kavya', 'Nikhil', 'Pooja', 'Aditya', 'Riya',
    'Pranav', 'Nandini', 'Harish', 'Shreya', 'Varun', 'Tanvi', 'Gautam', 'Ishita',
    'Rahul', 'Swathi', 'Deepak', 'Lakshmi', 'Sanjay', 'Divya',
  ];
  const lastNames = [
    'Sharma', 'Nair', 'Raja', 'Iyer', 'Krishnan', 'Menon', 'Subramanian', 'Patel',
    'Reddy', 'Verma', 'Babu', 'Sundaram', 'Kulkarni', 'Venkatesh', 'Pillai',
  ];
  const categories = ['3K Fun Run', '5K', '10K', '21.1K Half Marathon'];
  const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  const meals = ['Veg', 'Non-Veg', 'Veg', 'Standard'];
  const depts = ['CSE', 'ECE', 'EEE', 'Mechanical', 'Biotech', 'MBA', 'Medical', 'Alumni', 'Faculty'];

  const records = [];
  for (let i = 0; i < 60; i += 1) {
    const bibNum = 1001 + i;
    const f = firstNames[i % firstNames.length];
    const l = lastNames[(i * 3) % lastNames.length];
    const gender = i % 2 === 0 ? 'Male' : 'Female';
    // Make two pairs share a mobile number to demonstrate family/group lookup handling
    const mobileSeed = i === 12 ? 11 : i === 25 ? 24 : i;
    const mobile = `98${String(40100000 + mobileSeed * 1379).slice(0, 8)}`;
    const category = categories[i % categories.length];
    const jerseySize = sizes[(i * 7 + 2) % sizes.length];
    const mealType = meals[i % meals.length];
    const dept = depts[i % depts.length];

    records.push({
      bibId: String(bibNum),
      name: `${f} ${l}`,
      mobile,
      email: `${f.toLowerCase()}.${bibNum}@srmist.edu.in`,
      gender,
      category,
      jerseySize,
      mealType,
      extra: {
        Department: dept,
        Registration: i < 20 ? 'Early Bird' : 'Standard',
      },
    });
  }
  return records;
}

module.exports = { generateSampleParticipants };
