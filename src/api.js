const API_URL = "http://localhost:5000/api"; // Backend ka URL

export const fetchData = async () => {
  try {
    const response = await fetch(`${API_URL}/data`);
    const data = await response.json();
    console.log("Fetched Data:", data); // Console pe check karein
    return data;
  } catch (error) {
    console.error("Error fetching data:", error);
    return [];
  }
};
