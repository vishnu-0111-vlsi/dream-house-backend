import BackgroundImage from "./components/BackgroundImage";
import Popular from "./components/Popular";
import Explore from "./components/Explore";
import Footer from "./components/Footer";
import TrustFeatures from "./components/TrustFeatures";

export function Home(){
    return(
      <div>
      <BackgroundImage/>
      <br></br>
      <TrustFeatures/>
      <br></br>
      <Popular/>
      <br></br>
      <Explore/>
      <br></br>
      <Footer/>
      </div>
    )
}
