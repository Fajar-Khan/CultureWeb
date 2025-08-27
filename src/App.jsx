// App.jsx
import React from "react";
import { Routes, Route,BrowserRouter } from "react-router-dom";
import Art from "./components/Art";
import Music from "./components/Music";
import Festivals from "./components/Festivals";
import Cuisines from "./components/Cuisines";
import "./App.css";

const App = () => {
  return (
    <>
    <div className="App">
     
      <BrowserRouter>
      <Routes>
        <Route path="/" element={<Cuisines />} />
        <Route path="/art" element={<Art />} />
        <Route path="/festivals" element={<Festivals />} />
        <Route path="/music" element={<Music />} />
        
      </Routes>
      </BrowserRouter>
    </div>
    </>
  );
};

export default App;
